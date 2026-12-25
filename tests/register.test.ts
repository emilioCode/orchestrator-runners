import type { On } from 'claude-code'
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
}

/** Stands for the engine beneath the mod, and records what the mod asked of it. */
const engine = (on: On, world: World = {}) => {
  const seen = { spawned: [] as { prompt: string; cwd?: string }[], stopped: [] as string[], released: [] as string[], isolated: [] as string[], runners: [] as Runner[] }
  mock.clock(on, { now: 1000 })
  let version = 0
  on('state.get', () => ({ value: { value: { shape: 'runners-1', value: seen.runners }, version } }))
  on('state.set', (_, e) => {
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    seen.runners = (e.value as { value: Runner[] }).value
    version += 1
    return { value: { isSet: true, version } }
  })
  on('session.cwd', () => ({ value: '/repo' }))
  on('agent.limits', () => ({ value: { concurrent: 64, depth: 5, isBackgroundEnabled: true } }))
  on('agent.list', () => ({ value: [] }))
  on('process.run', () => ({
    value: {
      exitCode: world.isGit === false ? 128 : 0,
      stdout: world.isDirty ? ' M a.ts\n' : '',
      stderr: '',
      isStdoutTruncated: false,
      isStderrTruncated: false,
    },
  }))
  on('model.complete', () => ({
    value: {
      isAnswered: true as const,
      text: JSON.stringify({
        parts: Array.from({ length: world.parts ?? 2 }, (_, i) => ({ title: `Part ${i + 1}`, prompt: `Do ${i + 1}` })),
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
  return seen
}

/**
 * Launches, then gives each runner the agent id a real engine answers with: the
 * kit drops `agentId` from a test's `agent.spawn`, so the mod sees no start.
 */
const launched = async ($: Engine, seen: ReturnType<typeof engine>, args: string) => {
  const answer = await $.command.run(run(args))
  seen.runners = seen.runners.map(({ id, title, startedAt }) => ({
    id,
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
  expect(text).toContain('2 runners started')
  expect(text).toContain('uncommitted')
})

test('needs a git repository', async ($, on) => {
  const seen = engine(on, { isGit: false })
  expect((await $.command.run(run('2 tidy'))).text).toContain('git repository')
  expect(seen.spawned.length).toBe(0)
})
