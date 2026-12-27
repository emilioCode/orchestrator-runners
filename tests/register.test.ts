import type { AgentInfo, On, SessionUsage } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { Runner } from '../types'

const run = (args: string) => ({
  command: 'runners',
  args,
  origin: { kind: 'composer' as const },
  presentation: { isFullscreen: false, columns: 80 },
})

const turnEnd = (agentId: string, answer: string) => ({
  agentId,
  answer,
  reason: 'answer' as const,
  isAborted: false,
  durationMs: 1000,
  turnId: `turn-${agentId}`,
})

type World = {
  parts?: number
  isDirty?: boolean
  isGit?: boolean
  denySpawn?: boolean
  denyStop?: boolean
  keepsWork?: boolean
  /** What git answers in each runner's copy, by the copy's path. */
  git?: Record<string, { patch?: string; untracked?: string; diff?: string; others?: string; counts?: string }>
  /** How many of the first splits leave a deliverable out. */
  badSplits?: number
}

const answerGit = (world: World, argv: readonly string[], cwd = '') => {
  const copy = world.git?.[cwd]
  if (argv.includes('status')) return world.isDirty ? ' M a.ts\n' : ''
  if (argv.includes('--no-index')) return copy?.untracked ?? ''
  if (argv.includes('--no-color')) return copy?.patch ?? ''
  if (argv.includes('diff')) return copy?.diff ?? ''
  if (argv.includes('--others')) return copy?.others ?? ''
  if (argv.includes('grep')) return copy?.counts ?? ''
  return ''
}

/** Stands for the engine beneath the mod, and records what the mod asked of it. */
const engine = (on: On, world: World = {}) => {
  const seen = { spawned: [] as { prompt: string; cwd?: string }[], stopped: [] as string[], released: [] as string[], isolated: [] as string[], runners: [] as Runner[], version: 0, splits: 0, agents: [] as AgentInfo[], stored: [] as unknown[], opened: [] as string[] }
  const clock = mock.clock(on, { now: 1000 })
  const usage = {
    startedAt: 0,
    context: {} as SessionUsage['context'],
    rateLimits: [] as SessionUsage['rateLimits'],
    cost: { usd: 0 },
  }
  on('session.model', () => ({ value: 'claude-haiku-5-5' }))
  on('session.usage', () => ({ value: usage }))
  on('state.get', { key: 'runners' }, () => ({
    value: { value: { shape: 'runners-4', value: seen.runners }, version: seen.version },
  }))
  on('state.set', { key: 'runners' }, (_, e) => {
    if (e.ifVersion !== undefined && e.ifVersion !== seen.version) {
      return { value: { isSet: false, version: seen.version } }
    }
    seen.runners = (e.value as { value: Runner[] }).value
    seen.version += 1
    return { value: { isSet: true, version: seen.version } }
  })
  on('store.set', (_, e) => {
    seen.stored.push(e.value)
    return { value: undefined }
  })
  on('session.cwd', () => ({ value: '/repo' }))
  on('agent.limits', () => ({ value: { concurrent: 64, depth: 5, isBackgroundEnabled: true } }))
  on('agent.list', () => ({ value: seen.agents }))
  on('ui.open', (_, e) => {
    seen.opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.close', () => ({ value: undefined }))
  on('process.run', (_, e) => ({
    value: {
      exitCode: world.isGit === false ? 128 : 0,
      stdout: answerGit(world, e.argv, e.init?.cwd),
      stderr: '',
      isStdoutTruncated: false,
      isStderrTruncated: false,
    },
  }))
  on('model.complete', () => ({
    value: {
      isAnswered: true as const,
      text: JSON.stringify({
        deliverables: Array.from(
          { length: (world.parts ?? 2) + ((world.badSplits ?? 0) > seen.splits++ ? 1 : 0) },
          (_, i) => `d${i}`,
        ),
        parts: Array.from({ length: world.parts ?? 2 }, (_, i) => ({
          title: `Part ${i + 1}`,
          prompt: `Do ${i + 1}`,
          covers: [i],
        })),
      }),
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    },
  }))
  on('vcs.isolate', (_, e) => {
    seen.isolated.push(e.name)
    return { path: `/copies/${e.name}`, vcs: 'git' }
  })
  on('vcs.release', (_, e) => {
    seen.released.push(e.name)
    return world.keepsWork ? { kept: 'it holds work' } : { isReleased: true as const }
  })
  on('agent.spawn', (_, e) => {
    if (world.denySpawn) return { deny: 'no more agents' }
    seen.spawned.push({ prompt: e.prompt, cwd: e.cwd })
    return { model: 'test-model', agentId: `agent-${seen.spawned.length}` }
  })
  on('tool.call', { tool: 'TaskStop' }, (_, e) => {
    if (world.denyStop) return { deny: 'not now' }
    seen.stopped.push(e.task_id ?? '')
    return { result: { message: 'stopped', task_id: e.task_id ?? '', task_type: 'local_agent' } }
  })
  on('turn.complete', (_, e) => ({ text: e.answer }))
  return Object.assign(seen, { clock, usage })
}

/**
 * Launches, then gives each runner the agent id a real engine answers with: the
 * kit drops `agentId` from a test's `agent.spawn`, so the mod sees no start.
 */
const launched = async ($: Engine, seen: ReturnType<typeof engine>, args: string) => {
  const answer = await $.command.run(run(args))
  seen.runners = seen.runners.map(({ id, batch, title, startedAt }) => ({
    id,
    batch,
    title,
    startedAt,
    status: 'running',
    agentId: `agent-${id}`,
    worktree: { name: `copy-${id}`, path: `/copies/copy-${id}`, vcs: 'git' },
  }))
  seen.released.length = 0
  return answer
}

test('registers /runners when the session starts', async ($, on) => {
  const names: string[] = []
  on('command.register', (_, e) => {
    names.push(e.name)
    return { value: { command: e.name } }
  })
  mock.store(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(names).toEqual(['runners'])
})

test('/runners answers with its help', async $ => {
  expect((await $.command.run(run(''))).text).toContain('/runners <N> <task>')
})

test('launches each part in a worktree of its own', async ($, on) => {
  const seen = engine(on)
  const { text } = await $.command.run(run('2 tidy the code'))
  expect(seen.spawned.length).toBe(2)
  expect(new Set(seen.spawned.map(one => one.cwd)).size).toBe(2)
  expect(seen.spawned[0]!.prompt).toContain('Do 1')
  expect(seen.spawned[0]!.prompt).toContain('- Part 2')
  expect(text).toContain('1. Part 1')
})

test('records the end of a runner and removes a worktree without changes', async ($, on) => {
  const seen = engine(on)
  await launched($, seen, '2 tidy the code')
  await $.turn.complete(turnEnd('agent-1', 'All tidy.'))
  const { text } = await $.command.run(run('status'))
  expect(text).toContain('done')
  expect(text).toContain('All tidy.')
  expect(seen.released).toEqual(['copy-1'])
  expect(text).not.toContain('/copies/copy-1')
  expect(text).toContain('/copies/copy-2')
})

test('keeps a worktree that holds work', async ($, on) => {
  const seen = engine(on, { keepsWork: true })
  await launched($, seen, '1 tidy the code')
  await $.turn.complete(turnEnd('agent-1', 'Changed a.ts'))
  expect((await $.command.run(run('status'))).text).toContain('/copies/copy-1')
})

test('stops one runner, then the rest', async ($, on) => {
  const seen = engine(on, { parts: 3 })
  await launched($, seen, '3 tidy the code')
  await $.command.run(run('stop 2'))
  expect(seen.stopped).toEqual(['agent-2'])
  await $.command.run(run('stop'))
  expect([...seen.stopped].sort()).toEqual(['agent-1', 'agent-2', 'agent-3'])
  expect((await $.command.run(run('stop'))).text).toBe('No runner is running.')
  expect((await $.command.run(run('stop 9'))).text).toBe('There is no runner 9.')
})

test('a runner that could not be stopped still shows as running', async ($, on) => {
  const seen = engine(on, { denyStop: true })
  await launched($, seen, '1 tidy the code')
  expect((await $.command.run(run('stop 1'))).text).toContain('could not be stopped')
  expect((await $.command.run(run('status'))).text).toContain('running')
})

test('a refused subagent fails and leaves no worktree', async ($, on) => {
  const seen = engine(on, { denySpawn: true })
  const { text } = await $.command.run(run('1 tidy the code'))
  expect(text).toContain('no more agents')
  expect(seen.released.length).toBe(1)
})

test('holds to the limit, counting active runners', { options: { maxRunners: 3 } }, async ($, on) => {
  const seen = engine(on)
  await launched($, seen, '2 tidy the code')
  expect((await $.command.run(run('2 more'))).text).toContain('The limit is 3')
  expect(seen.spawned.length).toBe(2)
})

test('says so when the task gives fewer parts, or changes are uncommitted', async ($, on) => {
  engine(on, { isDirty: true })
  const { text } = await $.command.run(run('4 tidy the code'))
  expect(text).toContain('Runners started: 2')
  expect(text).toContain('uncommitted')
})

test('needs a git repository', async ($, on) => {
  const seen = engine(on, { isGit: false })
  expect((await $.command.run(run('2 tidy'))).text).toContain('git repository')
  expect(seen.spawned.length).toBe(0)
})

const agent = (id: number, tokenCount: number, usd: number): AgentInfo => ({
  id: `agent-${id}`,
  description: '',
  type: 'general-purpose',
  status: 'running',
  kind: 'local_agent',
  taskStatus: 'running',
  label: '',
  startTime: 0,
  cwd: '/',
  model: 'claude-opus-5-6',
  lastRequest: { at: 0, model: 'claude-opus-5-6', effort: 'medium' as const },
  tokenCount,
  tokenSamples: [],
  cost: { usd },
  hasRow: true,
})

const PANE = {
  plugin: 'orchestrator-runners',
  component: 'Pane',
  requestId: 'orchestrator-runners',
  props: {
    title: 'Runners',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

/** The main panel, above the prompt. */
const BAND = {
  plugin: 'orchestrator-runners',
  component: 'AbovePrompt',
  requestId: 'band',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 70,
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
  test(`the panel shows each runner live, and stops one, on ${surface}`, async ($, on) => {
    const seen = engine(on)
    await launched($, seen, '2 tidy the code')
    seen.agents = [agent(1, 40_200, 0.36), agent(2, 900, 0.004)]
    await $.command.run(run('status'))

    const ui = await $.ui.mount({ ...BAND, surface })
    // At 70 columns a terminal has no room for the time in a row.
    const time = surface === 'terminal' ? '' : '  0:00'
    expect(await ui.find({ type: 'Text', text: new RegExp(`^ 40.2k${time} ~\\$0.36$`) })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: new RegExp(`^   900${time} <\\$0.01$`) })).toBeDefined()
    await ui.press({ key: 'stop-2' })
    expect(seen.stopped).toEqual(['agent-2'])
    await ui.unmount()
  })
}

test('keeps the last figures of an agent the engine forgot', async ($, on) => {
  const seen = engine(on)
  await launched($, seen, '1 tidy the code')
  seen.agents = [agent(1, 40_200, 0.36)]
  await $.turn.complete(turnEnd('agent-1', 'Done.'))
  seen.agents = []
  expect((await $.command.run(run('status'))).text).toContain('40.2k tokens · 0:00 · ~$0.36')
})

test('the switch in the panel changes the language, and it is remembered', async ($, on) => {
  const seen = engine(on)
  await launched($, seen, '2 tidy the code')
  seen.agents = [agent(1, 40_200, 0.36)]
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /2 active · 0 ended/ })).toBeDefined()
  await ui.press({ key: 'language' })
  expect(await ui.find({ type: 'Text', text: /2 activos · 0 terminados/ })).toBeDefined()
  expect(seen.stored).toEqual(['es'])

  const { text } = await $.command.run(run('status'))
  expect(text).toContain('● trabajando · opus-5-6 · effort medium · 40,2k tokens · 0:00 · ~$0,36')
  expect((await $.command.run(run('lang en'))).text).toContain('English')
  expect(await ui.find({ type: 'Text', text: /2 active · 0 ended/ })).toBeDefined()
  await ui.unmount()
})

test('keeps the language and the layout after /clear', async ($, on) => {
  mock.store(on, { language: 'es', layout: 'tree' })
  on('classic.SessionStart', () => ({}))
  on('session.usage', () => ({ value: { startedAt: 0, context: {} as SessionUsage['context'], rateLimits: [], cost: { usd: 0 } } }))
  on('session.model', () => ({ value: 'claude-haiku-5-5' }))
  on('agent.list', () => ({ value: [] }))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /No runners yet/ })).toBeDefined()
  await $.classic.SessionStart({ source: 'clear' })
  expect(await ui.find({ type: 'Text', text: /Todavía no hay runners/ })).toBeDefined()
  await ui.unmount()
})

test('starts in the language of the last session', async ($, on) => {
  mock.store(on, { language: 'es' })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect((await $.command.run(run(''))).text).toContain('divide la tarea')
})

test('the main panel shows before any runner, and stays once they end', async ($, on) => {
  const seen = engine(on)
  seen.usage.rateLimits = [
    { kind: 'five_hour', percentUsed: 31 },
    { kind: 'seven_day', percentUsed: 5 },
  ]
  seen.usage.cost = { usd: 0.5 }
  await $.command.run(run('status'))
  let ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /No runners yet/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Session cost ~\$0.50 · Limits: session 31% · 7 d 5%/ })).toBeDefined()
  await ui.unmount()

  await launched($, seen, '2 tidy the code')
  expect(seen.opened).toEqual([])
  await $.command.run(run('stop'))
  ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /0 active · 2 ended/ })).toBeDefined()
  expect(await ui.find({ key: 'open-1' })).toBeDefined()
  await ui.press({ key: 'costs' })
  expect(seen.opened).toEqual(['orchestrator-runners'])
  await ui.unmount()
})

test('the panel shows the burn, the costs, and a limit about to run out', async ($, on) => {
  const seen = engine(on)
  const resetsAt = new Date(1000 + 130 * 60_000).toISOString()
  seen.usage.rateLimits = [{ kind: 'five_hour', percentUsed: 80, resetsAt }]
  await launched($, seen, '2 tidy the code')
  seen.agents = [agent(1, 0, 0), agent(2, 0, 0)]
  await $.command.run(run('status'))
  await seen.clock.advance(60_000)
  seen.agents = [agent(1, 45_000, 0.3), agent(2, 15_000, 0.1)]
  seen.usage.rateLimits = [{ kind: 'five_hour', percentUsed: 82, resetsAt }]
  seen.usage.cost = { usd: 0.52 }
  await $.command.run(run('status'))

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  for (const text of [
    /60.0k\/min/,
    /Session cost ~\$0.52 · runners ~\$24.00\/h/,
    /last 5 min/,
    /Session limit: 82% \(resets in 2 h 9 min\)/,
    /At this pace the session limit runs out in about 9 min/,
  ]) {
    expect(await ui.find({ type: 'Text', text })).toBeDefined()
  }
  await ui.unmount()
})

test('says so when there are no limits to show', async ($, on) => {
  const seen = engine(on)
  await launched($, seen, '1 tidy the code')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /reported no limits/ })).toBeDefined()
  await ui.unmount()
})

test('asks again for a split that leaves work out, then starts nothing', async ($, on) => {
  const seen = engine(on, { badSplits: 1 })
  await $.command.run(run('2 tidy the code'))
  expect(seen.splits).toBe(2)
  expect(seen.spawned.length).toBe(2)
})

test('starts no runner when every split leaves work out', async ($, on) => {
  const seen = engine(on, { badSplits: 2 })
  expect((await $.command.run(run('2 tidy the code'))).text).toContain('leaving work out')
  expect(seen.spawned.length).toBe(0)
})

const EDITED = ':100644 100644 a b M\0src/a.ts\x003\t1\tsrc/a.ts\0'

test('a runner opens to the files it read and changed, and back', async ($, on) => {
  const seen = engine(on, {
    git: {
      '/copies/copy-1': {
        diff: EDITED,
        others: 'src/new.ts\0',
        counts: 'src/new.ts\x0012\n',
        untracked: '--- /dev/null\n+++ b/src/new.ts\n@@ -0,0 +1 @@\n+const fresh = 1\n',
      },
    },
  })
  on('tool.call', { tool: 'Read' }, (_, e) =>
    e.file_path.endsWith('missing.md')
      ? { result: 'File does not exist.', isError: true as const }
      : {
          result: { type: 'text', file: { filePath: e.file_path, content: '', numLines: 0, startLine: 1, totalLines: 0 } },
        },
  )
  await launched($, seen, '2 tidy the code')
  seen.agents = [agent(1, 40_200, 0.36)]
  await $.command.run(run('status'))
  for (const file_path of ['/copies/copy-1/missing.md', '/copies/copy-1/README.md', '/copies/copy-1/src/a.ts', '/elsewhere/x.ts']) {
    await $.tool.call({ tool: 'Read', file_path, agentId: 'agent-1' })
  }

  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await band.press({ key: 'open-1' })
  // The list names each runner's model and effort, short.
  expect(await band.find({ type: 'Text', text: /^opus 5.6\s+med\s*$/ })).toBeDefined()
  // The list stays, and the runner shows beside it.
  expect(await band.find({ key: 'open-2' })).toBeDefined()
  await band.unmount()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  for (const text of [/opus-5-6 · effort medium · 40.2k tokens/, /^src\/$/, /^a.ts$/, /^edited \+3 −1$/, /^new.ts$/, /^new \+12 −0$/, /^README.md$/, /^read$/]) {
    expect(await ui.find({ type: 'Text', text })).toBeDefined()
  }
  expect(await ui.find({ type: 'Text', text: /x.ts/ })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: /missing/ })).toBe(undefined)
  expect(await ui.find({ key: 'file-README.md' })).toBe(undefined)
  await ui.press({ key: 'file-src/new.ts' })
  expect(await ui.find({ type: 'Text', text: /^   1 \+ const fresh = 1$/ })).toBeDefined()
  await ui.press({ key: 'back' })
  await ui.press({ key: 'file-src/a.ts' })
  expect(await ui.find({ type: 'Text', text: /No lines to show/ })).toBeDefined()
  await ui.press({ key: 'back' })
  await ui.press({ key: 'close' })
  expect(await ui.find({ type: 'Text', text: /^Costs$/ })).toBeDefined()
  await ui.unmount()
})

test('a runner reports its steps, and the bars show them', async ($, on) => {
  const seen = engine(on)
  await launched($, seen, '2 tidy the code')
  expect(seen.spawned[0]!.prompt).toContain('mcp__orchestrator-runners__progress')
  const report = { tool: 'mcp__orchestrator-runners__progress', done: 2, total: 4 }
  await $.tool.call({ ...report, agentId: 'agent-1' } as never)
  await $.tool.call({ ...report, done: 1 } as never)
  expect(seen.runners.map(one => one.progress)).toEqual([{ done: 2, total: 4 }, undefined])
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await band.find({ type: 'Text', text: /^███$/ })).toBeDefined()
  await band.press({ key: 'open-1' })
  await band.unmount()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /^2\/4$/ })).toBeDefined()
  await ui.unmount()
})

test('a dangerous command of a runner waits for the person', async ($, on) => {
  const seen = engine(on)
  on('tool.check', () => ({ decision: 'allow' }))
  await launched($, seen, '2 tidy the code')
  const check = (command: string, agentId?: string) =>
    $.tool.check({ tool: 'Bash', input: { command }, agentId } as never)
  expect(await check('rm -rf src', 'agent-2')).toMatchObject({
    decision: 'ask',
    reason: 'Runner 2 (Part 2) wants to run a command that deletes files for good',
  })
  expect((await check('npm test', 'agent-2')).decision).toBe('allow')
  // The person's own conversation, and agents of other origin, are not the mod's.
  expect((await check('rm -rf src')).decision).toBe('allow')
  expect((await check('rm -rf src', 'other')).decision).toBe('allow')
})

test('the brake can be turned off', { options: { brake: false } }, async ($, on) => {
  const seen = engine(on)
  on('tool.check', () => ({ decision: 'allow' }))
  await launched($, seen, '2 tidy the code')
  const verdict = await $.tool.check({ tool: 'Bash', input: { command: 'rm -rf src' }, agentId: 'agent-2' } as never)
  expect(verdict.decision).toBe('allow')
})

test('warns when two runners change the same file', async ($, on) => {
  const seen = engine(on, {
    git: { '/copies/copy-1': { diff: EDITED }, '/copies/copy-2': { diff: EDITED } },
  })
  await launched($, seen, '2 tidy the code')
  await $.turn.complete(turnEnd('agent-1', 'Done.'))
  expect((await $.command.run(run('status'))).text).not.toContain('same file')
  await $.turn.complete(turnEnd('agent-2', 'Done.'))
  expect((await $.command.run(run('status'))).text).toContain(
    'Runners 1, 2 changed the same file: src/a.ts',
  )
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /same file: src\/a.ts/ })).toBeDefined()
  await ui.unmount()
})

test('shows five runners a page, and a new launch returns to the first', async ($, on) => {
  const seen = engine(on, { parts: 5 })
  await launched($, seen, '5 tidy the code')
  let ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ key: 'next' })).toBe(undefined)
  await ui.unmount()

  await launched($, seen, '5 more')
  ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ key: 'open-5' })).toBeDefined()
  expect(await ui.find({ key: 'open-6' })).toBe(undefined)
  await ui.press({ key: 'previous' })
  expect(await ui.find({ key: 'open-5' })).toBeDefined()
  await ui.press({ key: 'next' })
  expect(await ui.find({ key: 'open-6' })).toBeDefined()
  expect(await ui.find({ key: 'open-5' })).toBe(undefined)
  await ui.press({ key: 'next' })
  expect(await ui.find({ key: 'open-6' })).toBeDefined()
  await ui.unmount()

  await $.command.run(run('stop'))
  await launched($, seen, '5 again')
  ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /^1 of 3$/ })).toBeDefined()
  await ui.unmount()
})

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) test(`the tree shows what each runner last touched, and unfolds its files, on ${surface}`, async ($, on) => {
  const seen = engine(on, {
    git: { '/copies/copy-1': { diff: EDITED, patch: '@@ -1 +1 @@\n-old\n+new\n' } },
  })
  on('tool.call', { tool: 'Edit' }, (_, e) => e.file_path.endsWith('b.ts') ? { deny: 'no' } : { result: { filePath: e.file_path, oldString: e.old_string, newString: e.new_string, originalFile: null, structuredPatch: [], userModified: false, replaceAll: false } })
  await launched($, seen, '2 tidy the code')
  await $.command.run(run('status'))
  for (const file_path of ['/copies/copy-1/src/a.ts', '/copies/copy-1/src/b.ts']) {
    await $.tool.call({ tool: 'Edit', file_path, old_string: 'old', new_string: 'new', agentId: 'agent-1' })
  }

  const ui = await $.ui.mount({ ...BAND, surface })
  await ui.press({ key: 'layout' })
  expect(seen.stored).toEqual(['tree'])
  for (const text of [/^Orchestrator$/, /^haiku 5.5$/, /^last wrote src\/a.ts$/]) {
    expect(await ui.find({ type: 'Text', text })).toBeDefined()
  }
  await ui.press({ key: 'unfold-1' })
  expect(await ui.find({ type: 'Text', text: /^last wrote/ })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: /^edited \+3 −1$/ })).toBeDefined()
  await ui.press({ key: 'file-1-src/a.ts' })
  const pane = await $.ui.mount({ ...PANE, surface })
  expect(await pane.find({ type: 'Text', text: /^   1 − old$/ })).toBeDefined()
  await pane.unmount()
  expect(await ui.find({ type: 'Text', text: /^Orchestrator$/ })).toBeDefined()
  await ui.press({ key: 'unfold-1' })
  expect(await ui.find({ key: 'file-1-src/a.ts' })).toBe(undefined)
  await ui.press({ key: 'layout' })
  expect(await ui.find({ type: 'Text', text: /^Orchestrator$/ })).toBe(undefined)
  await ui.unmount()
})

type Node = { type?: string; props?: Record<string, unknown>; children?: unknown }

const childrenOf = (node: Node) =>
  [node.children ?? node.props?.children].flat(9).filter((one): one is Node => typeof one === 'object' && one !== null)

/** The rows the terminal takes for a drawing whose lines are all cut, never wrapped. */
const rowsOf = (node: Node): number => {
  if (node.type !== 'Box') return 1
  const rows = childrenOf(node).map(rowsOf).filter(Boolean)
  const gap = Number(node.props?.rowGap ?? 0) * Math.max(0, rows.length - 1)
  const inner =
    node.props?.flexDirection === 'column' ? rows.reduce((sum, one) => sum + one, gap) : Math.max(0, ...rows)
  return inner + (node.props?.borderStyle ? 2 : 0)
}

const bordersOf = (node: Node): number =>
  (node.props?.borderStyle ? 1 : 0) + childrenOf(node).reduce((sum, one) => sum + bordersOf(one), 0)

/** The panel in a terminal of that many rows: what it takes, and what it shows. */
const sized = async ($: Engine, bodyRows: number, bodyColumns = 100) => {
  const ui = await $.ui.mount({
    ...BAND,
    surface: 'terminal',
    props: { ...BAND.props, bodyColumns, scroll: { offset: 0, bodyRows } },
  })
  const drawn = (await ui.drawn()) as unknown as Node
  const opens = (await ui.findAll({ type: 'Button' })).filter(one => one.key?.startsWith('open-'))
  const found = {
    rows: rowsOf(drawn),
    borders: bordersOf(drawn),
    runners: opens.length,
    pager: (await ui.find({ key: 'next' })) !== undefined,
    root: (await ui.find({ type: 'Text', text: /^Orchestrator$/ })) !== undefined,
    title: (await ui.find({ type: 'Text', text: /^1 x/ }))?.text.length,
  }
  await ui.unmount()
  return found
}

/** For each height: borders, rows drawn, runners shown, and whether the page buttons are. */
const measured = async ($: Engine, heights: readonly number[]) => {
  const all: [number, number, number, number, boolean][] = []
  for (const bodyRows of heights) {
    const one = await sized($, bodyRows)
    all.push([bodyRows, one.borders, one.rows, one.runners, one.pager])
  }
  return all
}

test('a short terminal drops the inner border, then the outer one, to fit the list', async ($, on) => {
  const seen = engine(on, { parts: 3 })
  await launched($, seen, '3 tidy the code')
  expect(await measured($, [36, 9, 8, 7, 6, 5, 4, 3])).toEqual([
    [36, 2, 9, 3, false],
    [9, 2, 9, 3, false],
    [8, 1, 7, 3, false],
    [7, 1, 7, 3, false],
    [6, 0, 5, 3, false],
    [5, 0, 5, 3, false],
    [4, 0, 4, 1, true],
    // Only the header and one runner fit: no row is left for the page buttons.
    [3, 0, 3, 1, false],
  ])
})

test('a short terminal drops the borders of the tree, and the orchestrator gives way last', async ($, on) => {
  const seen = engine(on, { parts: 3 })
  await launched($, seen, '3 tidy the code')
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'layout' })
  await ui.unmount()
  expect(await measured($, [36, 13, 11, 9, 8, 6, 4, 3])).toEqual([
    [36, 2, 10, 3, false],
    [13, 2, 10, 3, false],
    [11, 2, 9, 3, false],
    [9, 2, 9, 3, false],
    [8, 1, 7, 3, false],
    [6, 0, 5, 3, false],
    [4, 0, 4, 1, true],
    [3, 0, 3, 1, false],
  ])
  expect((await sized($, 36)).root).toBe(true)
  expect((await sized($, 11)).root).toBe(false)
})

test('a short terminal drops the borders of the empty panel', async ($, on) => {
  engine(on)
  expect(await measured($, [36, 6, 5, 4, 3, 2])).toEqual([
    [36, 2, 6, 0, false],
    [6, 2, 6, 0, false],
    [5, 1, 4, 0, false],
    [4, 1, 4, 0, false],
    [3, 0, 2, 0, false],
    [2, 0, 2, 0, false],
  ])
})

test('counts the page buttons among the rows', async ($, on) => {
  const seen = engine(on, { parts: 7 })
  await launched($, seen, '7 tidy the code')
  expect(await measured($, [12, 11, 10, 9, 7])).toEqual([
    [12, 2, 12, 5, true],
    [11, 1, 10, 5, true],
    [10, 1, 10, 5, true],
    [9, 0, 8, 5, true],
    [7, 0, 7, 4, true],
  ])
})

test('counts the warnings and the name of the session among the rows', async ($, on) => {
  const seen = engine(on, {
    parts: 3,
    git: { '/copies/copy-1': { diff: EDITED }, '/copies/copy-2': { diff: EDITED } },
  })
  on('tool.call', { tool: 'ListAgents' }, () => ({
    result: { listing: 'This session is demo [abc123] — and no others' },
  }))
  await launched($, seen, '3 tidy the code')
  // Opening a runner reads what it changed.
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await band.press({ key: 'open-1' })
  await band.press({ key: 'open-2' })
  expect((await $.command.run(run('status'))).text).toContain('same file')
  await band.unmount()
  expect(await measured($, [11, 10, 8, 6])).toEqual([
    [11, 2, 11, 3, false],
    [10, 1, 9, 3, false],
    [8, 0, 7, 3, false],
    [6, 0, 6, 1, true],
  ])
})

test('never takes more rows than it has, down to the header and one runner', async ($, on) => {
  const seen = engine(on, { parts: 7 })
  await launched($, seen, '7 tidy the code')
  for (const layout of ['list', 'tree']) {
    for (let bodyRows = 3; bodyRows <= 20; bodyRows++) {
      const { rows, runners } = await sized($, bodyRows)
      expect({ layout, bodyRows, isWithin: rows <= bodyRows, hasRunner: runners > 0 }).toEqual({
        layout,
        bodyRows,
        isWithin: true,
        hasRunner: true,
      })
    }
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    await ui.press({ key: 'layout' })
    await ui.unmount()
  }
})

test('a border that goes leaves its columns to the titles', async ($, on) => {
  const seen = engine(on, { parts: 3 })
  await launched($, seen, '3 tidy the code')
  seen.runners = seen.runners.map(one => ({ ...one, title: 'x'.repeat(90) }))
  expect((await sized($, 36)).title).toBe(43)
  expect((await sized($, 8)).title).toBe(47)
  // Without either border the bars have room to be whole, two columns wider.
  expect((await sized($, 6)).title).toBe(49)
})

test('an isolated subagent shows all its worktree changed, and is never released', async ($, on) => {
  const path = '/repo/.claude/worktrees/agent-x'
  const seen = engine(on, {
    git: { [path]: { diff: ':100644 100644 a b M\0src/a.ts\x001\t1\tsrc/a.ts\0' } },
  })
  const changed: Record<string, unknown>[] = []
  on('state.set', { key: 'files' }, (_, e, next) => {
    changed.push((e.value as { value: Record<string, unknown> }).value)
    return next(e)
  })
  seen.runners = [
    { id: 1, batch: 1, title: 'alone', status: 'running', agentId: 'agent-1', startedAt: 1, cwd: path, isIsolated: true },
  ]
  await $.turn.complete(turnEnd('agent-1', 'Done.'))
  expect(JSON.stringify(changed.at(-1))).toContain('src/a.ts')
  expect(seen.released).toEqual([])
  expect((await $.command.run(run('status'))).text).toContain(path)
})

test('/runners clean says nothing was removed outside a repository', async ($, on) => {
  engine(on, { isGit: false })
  on('session.root', () => ({ value: '/repo' }))
  expect((await $.command.run(run('clean'))).text).toContain('Nothing was removed')
})

/** The columns a drawing asks for, its texts whole. */
const columnsOf = (node: Node | string): number => {
  if (typeof node === 'string') return node.length
  const inside = [node.children ?? node.props?.children]
    .flat(9)
    .filter((one): one is Node | string => typeof one === 'string' || (typeof one === 'object' && one !== null))
  if (node.type === 'Button') {
    const label = String(node.props?.label ?? '')
    const length = label ? label.length : inside.reduce<number>((sum, one) => sum + columnsOf(one), 0)
    return node.props?.plain ? length : length + 4
  }
  if (node.type === 'Client') return 1
  if (typeof node.props?.width === 'number') return node.props.width
  const widths = inside.map(columnsOf)
  if (node.type !== 'Box') return widths.reduce((sum, one) => sum + one, 0)
  const edges = (node.props?.borderStyle ? 2 : 0) + 2 * Number(node.props?.paddingX ?? 0)
  if (node.props?.flexDirection === 'column') return edges + Math.max(0, ...widths)
  const shown = widths.filter(Boolean)
  const gap = Number(node.props?.gap ?? 0) * Math.max(0, shown.length - 1)
  return edges + gap + shown.reduce((sum, one) => sum + one, 0)
}

/** The rows that open a runner, the innermost Box that holds each whole. */
const runnerRows = (node: Node): Node[] => {
  if (node.props?.justifyContent === 'space-between' && JSON.stringify(node).includes('"open-')) {
    const below = childrenOf(node).flatMap(runnerRows)
    if (below.length === 0) return [node]
    return below
  }
  return childrenOf(node).flatMap(runnerRows)
}

/** Two runners at work, one long and dear enough to widen its time and cost. */
const uneven = async ($: Engine, seen: ReturnType<typeof engine>) => {
  await launched($, seen, '2 tidy the code')
  seen.runners = seen.runners.map(one => ({
    ...one,
    title: 'x'.repeat(90),
    startedAt: one.id === 1 ? 1000 - (559 * 60 + 30) * 1000 : one.startedAt,
  }))
  const sonnet = (id: number, usd: number) => ({ ...agent(id, 40_200, usd), model: 'claude-sonnet-5-6' })
  seen.agents = [sonnet(1, 14.64), sonnet(2, 0.36)]
  await $.command.run(run('status'))
}

const wide = (bodyColumns: number) => ({
  ...BAND,
  surface: 'terminal' as const,
  props: { ...BAND.props, bodyColumns },
})

for (const layout of ['list', 'tree']) {
  test(`aligns the columns by their widest text, in the ${layout}`, async ($, on) => {
    const seen = engine(on)
    await uneven($, seen)
    const ui = await $.ui.mount(wide(120))
    if (layout === 'tree') await ui.press({ key: 'layout' })
    const figures = await ui.findAll({ type: 'Text', text: /^ 40\.2k +\d+:\d\d +~\$/ })
    expect(figures.map(one => one.text)).toEqual([' 40.2k 559:30 ~$14.64', ' 40.2k   0:00  ~$0.36'])
    const models = await ui.findAll({ type: 'Text', text: /^sonnet 5\.6 +med *$/ })
    expect(models.length).toBe(2)
    await ui.unmount()
  })

  test(`never draws a runner's row wider than the panel, in the ${layout}`, async ($, on) => {
    const seen = engine(on)
    await uneven($, seen)
    const first = await $.ui.mount(wide(120))
    if (layout === 'tree') await first.press({ key: 'layout' })
    await first.unmount()
    // Under 60 columns the tree was already too wide before this.
    for (let bodyColumns = layout === 'tree' ? 70 : 50; bodyColumns <= 130; bodyColumns++) {
      const ui = await $.ui.mount(wide(bodyColumns))
      const rows = runnerRows((await ui.drawn()) as unknown as Node)
      expect(rows.length).toBe(2)
      // The frames take four columns each.
      const isWithin = rows.every(row => columnsOf(row) <= bodyColumns - 8)
      expect({ bodyColumns, isWithin }).toEqual({ bodyColumns, isWithin: true })
      await ui.unmount()
    }
  })

  test(`leaves the time out of every row when the titles would be too narrow, in the ${layout}`, async ($, on) => {
    const seen = engine(on)
    await uneven($, seen)
    const first = await $.ui.mount(wide(85))
    if (layout === 'tree') await first.press({ key: 'layout' })
    expect((await first.findAll({ type: 'Text', text: /^ 40\.2k +~\$/ })).length).toBe(2)
    expect(await first.find({ type: 'Text', text: /^ 40\.2k +\d+:\d\d/ })).toBe(undefined)
    // The header keeps the total.
    expect(await first.find({ type: 'Text', text: /559:30 · / })).toBeDefined()
    await first.unmount()
    const ui = await $.ui.mount(wide(112))
    expect((await ui.findAll({ type: 'Text', text: /^ 40\.2k +\d+:\d\d +~\$/ })).length).toBe(2)
    await ui.unmount()
  })
}

test('shows the time while the title keeps thirty columns beside it', async ($, on) => {
  const seen = engine(on)
  await launched($, seen, '1 tidy the code')
  seen.runners = seen.runners.map(one => ({ ...one, title: 'x'.repeat(90) }))
  seen.agents = [{ ...agent(1, 40_200, 0.36), model: 'claude-sonnet-5-6' }]
  await $.command.run(run('status'))
  const at = async (bodyColumns: number) => {
    const ui = await $.ui.mount(wide(bodyColumns))
    const found = {
      isTimed: (await ui.find({ type: 'Text', text: /^ 40\.2k +0:00 / })) !== undefined,
      title: (await ui.find({ type: 'Text', text: /^1 x/ }))?.text.length,
    }
    await ui.unmount()
    return found
  }
  expect(await at(97)).toEqual({ isTimed: true, title: 30 })
  expect(await at(96)).toEqual({ isTimed: false, title: 35 })
})

test('the mark of a runner at work moves, and rests when asked or unseen', async ($, on) => {
  const seen = engine(on)
  await launched($, seen, '1 tidy the code')
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const shown = async () => JSON.stringify(await ui.drawn({ in: 'spin-1' }))
  expect(await shown()).toContain('⠋')
  await ui.advance(120)
  expect(await shown()).toContain('⠙')
  await ui.setWindowFocused(false)
  await ui.advance(600)
  expect(await shown()).toContain('⠙')
  await ui.setWindowFocused(true)
  await ui.setMotionReduced(true)
  await ui.advance(600)
  expect(await shown()).toContain('●')
  await ui.unmount()
})

for (const [surface, isMoving] of [['terminal', true], ['desktop', true], ['vscode', false], ['mobile', false]] as const) {
  test(`only a runner at work has a moving mark, on ${surface}`, async ($, on) => {
    const seen = engine(on)
    await launched($, seen, '2 tidy the code')
    await $.turn.complete(turnEnd('agent-1', 'All tidy.'))
    for (let turn = 0; turn < 2; turn++) {
      const ui = await $.ui.mount({ ...BAND, surface })
      expect((await ui.find({ key: 'spin-1' })) !== undefined).toBe(false)
      expect((await ui.find({ key: 'spin-2' })) !== undefined).toBe(isMoving)
      expect(await ui.find({ type: 'Text', text: /^✓$/ })).toBeDefined()
      expect((await ui.find({ type: 'Text', text: /^●$/ })) !== undefined).toBe(!isMoving)
      await ui.press({ key: 'layout' })
      await ui.unmount()
    }
  })
}
