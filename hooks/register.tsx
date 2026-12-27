import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren } from 'claude-code'

import type { Diff, Language, Lately, Layout, Runner, Spending, Touched, View } from '../types'
import { dangerOf } from './brake'
import { branches } from './branches'
import { addSample, byModel, chart, paceOf, perMinute, spark, timeLeft } from './burn'
import { clean } from './clean'
import { DELEGATE_SECTION, track } from './delegate'
import { readPatch, wrapLines } from './diff'
import { MOST_FILES, conflicts, readDiff, readUntracked, tree, within } from './files'
import {
  cleanText,
  current,
  cut,
  dollars,
  elapsed,
  facts,
  inOrder,
  isActive,
  modelName,
  modelShort,
  shortEffort,
  pageOf,
  span,
  statusText,
  tokens,
  totals,
  totalsText,
} from './format'
import { parse } from './parse'
import { filled, PROGRESS_REQUEST, progressSpec, readProgress } from './progress'
import { approvalOf, readRememberable } from './remember'
import { readSessionName } from './session'
import { SPLIT_SCHEMA, readParts, runnerPrompt, splitPrompt } from './split'
import type { Part } from './split'
import { textFor } from './text'
import type { Text as Texts } from './text'

// Change the tag when a Runner's fields change: it declines older stored values.
const runners = atom({ plugin: 'orchestrator-runners', key: 'runners' } as const, [], {
  shape: 'runners-4',
})
const noFiles: Record<string, Touched> = {}
const files = atom({ plugin: 'orchestrator-runners', key: 'files' } as const, noFiles, {
  shape: 'files-2',
})
const firstView: View = { page: 0, filePage: 0, linePage: 0, expanded: [], treePage: 0 }
const view = atom({ plugin: 'orchestrator-runners', key: 'view' } as const, firstView, {
  shape: 'view-3',
})
const noDiff: Diff | null = null
const diff = atom({ plugin: 'orchestrator-runners', key: 'diff' } as const, noDiff as Diff | null, {
  shape: 'diff-1',
})
const samples = atom({ plugin: 'orchestrator-runners', key: 'samples' } as const, [], {
  shape: 'samples-1',
})
const noSpending: Spending = { limits: [] }
const spending = atom({ plugin: 'orchestrator-runners', key: 'spending' } as const, noSpending, {
  shape: 'spending-2',
})
const shownAt = atom({ plugin: 'orchestrator-runners', key: 'now' } as const, 0)

const language = atom({ plugin: 'orchestrator-runners', key: 'language' } as const, 'en')

const auto = atom({ plugin: 'orchestrator-runners', key: 'auto' } as const, true)

const sessionName = atom({ plugin: 'orchestrator-runners', key: 'sessionName' } as const, '')

/** Begins the key of each moving mark, by which a fault names it. */
const SPINNER_KEY = 'spin-'

/** Set when the moving mark failed to draw: the rows keep a still one. */
const isStill = atom({ plugin: 'orchestrator-runners', key: 'isStill' } as const, false)

const layout = atom(
  { plugin: 'orchestrator-runners', key: 'layout' } as const,
  'list' as Layout,
)

const arrange = async ($: EngineInterface, chosen: Layout) => {
  await update($, layout, () => chosen)
  await $.store.set('layout', chosen)
}

// The texts of the chosen language. Read while drawing, it draws again on a change.
const texts = async ($: EngineInterface) => textFor(await read($, language))

const speak = async ($: EngineInterface, chosen: Language) => {
  await update($, language, () => chosen)
  await $.store.set('language', chosen)
}

// Not a theme key: every theme has its own accent, and this one means "at work".
const BLUE = '#4a9eff'
const COLOR = {
  starting: 'inactive',
  running: BLUE,
  done: 'success',
  failed: 'error',
  stopped: 'inactive',
} as const

const PAGE = 5
/** Rows of the tree on a page. */
const TREE_PAGE = 10
/** Rows the tree needs, under the header, to show the orchestrator above the runners. */
const ROOT_ROOM = 7
const EFFORT_COLUMNS = 5
/** The narrowest the model, tokens, time and cost columns are; wider text widens its column. */
const LEAST = { model: 6, tokens: 6, time: 5, usd: 6 }
/** A row shows its time only while the title keeps this many columns beside it. */
const TITLE_WITH_TIME = 30

/** Rows a page takes: all when they fit, else one fewer, for the page buttons. */
const fitting = (count: number, room: number, most: number) =>
  count <= Math.min(most, room) ? Math.max(1, count) : Math.max(1, Math.min(most, room - 1))
const PACE_COLUMNS = 8
const BAR_COLUMNS = 8
const LEAST_TITLE = 4
const PANE = 'orchestrator-runners'
/** Each frame, the panel's and the runners', takes a row above and below, and two columns on each side. */
const FRAME_ROWS = 2
const FRAME_COLUMNS = 4
/**
 * How many frames fit beside `fixed` rows and what goes under them, the inner
 * one dropped first; `needed` is told the rows that many frames leave.
 */
const framesFor = (bodyRows: number, fixed: number, needed: (room: number) => number) =>
  [2, 1].find(count => {
    const room = bodyRows - fixed - count * FRAME_ROWS
    return room >= needed(room)
  }) ?? 0
/** Opens the pane; first of all, as the engine seats at any width only what a press asks. */
/** Above the prompt the pane stays low, so that the list fits under it; a file's lines may take more. */
const paneRows = (file: string | undefined) => (file === undefined ? 6 : undefined)

const openPanel = async ($: EngineInterface) => {
  const { file } = await read($, view)
  const answer = await $.ui.open({ id: PANE, title: 'Runners', rows: paneRows(file) })
  await refresh($)
  return answer
}

/** The pane's own button: no `ui.close` hook of this plugin hears its own call. */
const closePanel = async ($: EngineInterface) => {
  await $.ui.close({ id: PANE })
  await update($, view, one => ({ ...one, open: undefined, file: undefined }))
}

const patch = ($: EngineInterface, id: number, change: Partial<Runner>) =>
  update($, runners, list =>
    list.map(one => (one.id === id ? { ...one, ...change } : one)),
  )

/** Reads what every runner and the session have used, and moves the shown time on. */
const refresh = async ($: EngineInterface) => {
  const agents = new Map((await $.agent.list()).map(one => [one.id, one]))
  const now = await $.clock.now()
  await update($, runners, list =>
    list.map(one => {
      const agent = one.agentId === undefined ? undefined : agents.get(one.agentId)
      if (!agent) return one
      return {
        ...one,
        model: agent.model ?? one.model,
        effort: agent.lastRequest ? agent.lastRequest.effort : one.effort,
        tokens: Math.max(agent.tokenCount, one.tokens ?? 0),
        usd: agent.cost?.usd ?? one.usd,
        // The engine goes on reading an ended agent, which would flatten its line.
        pace: isActive(one) && agent.tokenSamples.length > 1 ? paceOf(agent.tokenSamples) : one.pace,
      }
    }),
  )
  const { cost, rateLimits } = await $.session.usage()
  const model = await $.session.model().catch(() => undefined)
  await update($, spending, () => ({
    model,
    usd: cost?.usd,
    limits: rateLimits.map(({ kind, percentUsed, resetsAt }) => ({ kind, percentUsed, resetsAt })),
  }))
  const sum = totals(await read($, runners), now)
  await update($, samples, list =>
    addSample(list, {
      at: now,
      tokens: sum.tokens,
      usd: sum.usd,
      limits: Object.fromEntries(rateLimits.map(one => [one.kind, one.percentUsed])),
    }),
  )
  await update($, shownAt, () => now)
}

/** Reads the session's name, which Claude Code gives or `/rename` changes. */
const naming = async ($: EngineInterface) => {
  const answer = await $.tool.call({ tool: 'ListAgents' })
  if (answer.deny !== undefined || answer.isError) return
  const name = readSessionName(answer.result.listing)
  if (name !== undefined) await update($, sessionName, () => name)
}

// Without the lock, the runner's own git commands never wait for these.
const gitIn = ($: EngineInterface, cwd: string, args: readonly string[]) =>
  $.process.run(['git', '--no-optional-locks', '--literal-pathspecs', ...args], { cwd })

/** Reads the changes of the file the panel shows, when it is one of this runner's. */
const readShown = async ($: EngineInterface, id: number) => {
  const { open, file } = await read($, view)
  if (open !== id || file === undefined) return
  const runner = (await read($, runners)).find(one => one.id === id)
  const kind = (await read($, files))[id]?.changes.find(one => one.path === file)?.kind
  const patchOf = async (): Promise<Diff['lines']> => {
    const folder = runner?.worktree?.path ?? runner?.cwd
    if (!runner || !folder || !kind) return undefined
    const args = ['diff', '--no-color', '--no-ext-diff', '--no-renames']
    const tracked = await gitIn($, folder, [...args, runner.base || 'HEAD', '--', file])
    if (tracked.exitCode !== 0) return undefined
    if (tracked.stdout !== '' || kind !== 'new') return readPatch(tracked.stdout)
    // Git knows nothing of a file never added, so it is compared with an empty one.
    const added = await gitIn($, folder, [...args, '--no-index', '--', '/dev/null', file])
    return added.exitCode === null || added.exitCode > 1 ? undefined : readPatch(added.stdout)
  }
  const lines = await patchOf().catch(() => undefined)
  const now = await read($, view)
  if (now.open === id && now.file === file) await update($, diff, () => ({ id, path: file, lines }))
}

/** Reads from git what the runner changed, by whatever means it did. */
const scan = async ($: EngineInterface, id: number) => {
  const before = (await read($, runners)).find(one => one.id === id)
  const folder = before?.worktree?.path ?? before?.cwd
  if (!before || !folder) return
  // A shared folder holds others' changes too, so only what this one wrote is read.
  const isAlone = before.worktree !== undefined || before.isIsolated === true
  const only = isAlone ? [] : ((await read($, files))[id]?.writes ?? [])
  if (!isAlone && only.length === 0) return
  const git = (...args: string[]) => gitIn($, folder, args)
  // The engine removes a subagent's unchanged worktree, so its folder may be gone.
  const answers = await Promise.all([
    git('diff', '--raw', '--numstat', '-z', '--no-renames', '--no-ext-diff', before.base || 'HEAD', '--', ...only),
    git('ls-files', '--others', '--exclude-standard', '-z', '--', ...only),
  ]).catch(() => undefined)
  if (!answers) return
  const [diff, others] = answers
  if (diff.exitCode !== 0 || others.exitCode !== 0) return
  const paths = others.stdout.split('\0').filter(Boolean).slice(0, MOST_FILES)
  const counts =
    paths.length === 0
      ? ''
      : (await git('grep', '--untracked', '-I', '-c', '-z', '-e', '', '--', ...paths)).stdout
  const changes = [...readDiff(diff.stdout), ...readUntracked(others.stdout, counts)]
  // A reading begun while it worked must not replace the one made at its end.
  const after = (await read($, runners)).find(one => one.id === id)
  if (after?.status !== before.status) return
  await update($, files, all => ({ ...all, [id]: { reads: [], ...all[id], changes } }))
  await readShown($, id)
}

/** Shows a runner, or one of its files, in the pane; with neither, the costs. */
const show = async ($: EngineInterface, what: Pick<View, 'open' | 'file'>) => {
  await update($, view, one => ({
    ...one,
    open: what.open,
    file: what.file,
    filePage: 0,
    linePage: 0,
  }))
  await openPanel($)
  if (what.open !== undefined) await scan($, what.open)
}

const SCAN_EVERY = 5000
let scannedAt = 0

let ticking: { cancel: () => void } | undefined

/** Refreshes every second for as long as a runner works. */
const watch = ($: EngineInterface) => {
  ticking ??= $.clock.every(1000, () => {
    void (async () => {
      await refresh($)
      const active = (await read($, runners)).filter(isActive)
      if (active.length === 0) {
        ticking?.cancel()
        ticking = undefined
      }
      const now = await $.clock.now()
      if (now - scannedAt < SCAN_EVERY) return
      scannedAt = now
      await Promise.all(active.map(one => scan($, one.id)))
    })().catch(() => {})
  })
}

/** Removes the runner's worktree when it holds no work; one with changes stays. */
const tidy = async ($: EngineInterface, id: number) => {
  await scan($, id).catch(() => {})
  const worktree = (await read($, runners)).find(one => one.id === id)?.worktree
  if (!worktree) return
  const answer = await $.vcs.release({
    path: worktree.path,
    name: worktree.name,
    vcs: worktree.vcs,
    isDiscard: false,
    reason: 'the runner ended without changes',
  })
  if ('isReleased' in answer && answer.isReleased) {
    await patch($, id, { worktree: undefined })
  }
}

const split = async (
  $: EngineInterface,
  count: number,
  task: string,
  cwd: string,
): Promise<Part[] | string> => {
  const t = await texts($)
  if (count === 1) return [{ title: task.slice(0, 40), prompt: task }]
  const files = await $.process.run(['git', 'ls-files'], { cwd })
  const prompt = splitPrompt(count, task, files.stdout.split('\n').filter(Boolean))
  // A reply that leaves work out is asked for once more, then refused.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const reply = await $.model.complete({
      model: 'sonnet',
      prompt,
      schema: SPLIT_SCHEMA,
      maxTokens: 8000,
    })
    if (!reply.isAnswered) return t.splitFailed(reply.reason)
    const parts = readParts(reply.text, count)
    if (parts) return parts
  }
  return t.splitUnusable
}

const start = async (
  $: EngineInterface,
  runner: Runner,
  prompt: string,
  cwd: string,
) => {
  const t = await texts($)
  const fail = (note: string) =>
    $.clock.now().then(endedAt => patch($, runner.id, { status: 'failed', note, endedAt }))
  try {
    const name = `runners/${runner.startedAt.toString(36)}-${runner.id}`
    const copy = await $.vcs.isolate({ name, from: cwd, for: 'agent', base: 'head' })
    if (copy.deny !== undefined) return await fail(copy.deny)
    const { path, vcs, branch } = copy
    await patch($, runner.id, { worktree: { name, path, vcs, branch } })

    const agent = await $.agent.spawn({
      prompt: `${prompt}\n\n${PROGRESS_REQUEST}`,
      description: runner.title,
      cwd: path,
    })
    if (agent.deny !== undefined || !agent.agentId) {
      await fail(agent.deny ?? t.notStarted)
      return await tidy($, runner.id)
    }
    await patch($, runner.id, {
      status: 'running',
      agentId: agent.agentId,
      model: agent.model,
    })
  } catch (error) {
    await fail(error instanceof Error ? error.message : String(error))
    await tidy($, runner.id)
  }
}

const launch = async (
  $: EngineInterface,
  count: number,
  task: string,
  max: number,
) => {
  const t = await texts($)
  const { concurrent, isBackgroundEnabled } = await $.agent.limits()
  if (!isBackgroundEnabled) return t.noBackground
  const limit = Math.min(max, concurrent)
  const active = (await read($, runners)).filter(isActive).length
  if (active + count > limit) {
    return t.tooMany(limit, active)
  }

  const cwd = await $.session.cwd()
  // The runners' own worktrees are no change of the person's.
  const git = await $.process.run(
    ['git', 'status', '--porcelain', '--', ':/', ':(top,exclude).claude/worktrees'],
    { cwd },
  )
  if (git.exitCode !== 0) return t.noGit

  const parts = await split($, count, task, cwd)
  if (typeof parts === 'string') return parts
  const head = await $.process.run(['git', 'rev-parse', 'HEAD'], { cwd })

  const startedAt = await $.clock.now()
  let fresh: Runner[] = []
  await update($, runners, list => {
    const last = Math.max(0, ...list.map(one => one.id))
    fresh = parts.map((part, i) => ({
      id: last + i + 1,
      batch: last + 1,
      title: part.title,
      status: 'starting' as const,
      startedAt,
      base: head.stdout.trim() || undefined,
    }))
    return [...list, ...fresh]
  })
  await update($, shownAt, () => startedAt)
  // The pane keeps the runner it shows.
  await update($, view, ({ open, file }) => ({ ...firstView, open, file }))
  watch($)
  // One at a time: git locks the repository while it adds a worktree.
  for (const [i, runner] of fresh.entries()) {
    const part = parts[i]!
    await start($, runner, runnerPrompt(task, part, parts.filter(one => one !== part)), cwd)
  }

  const ids = new Set(fresh.map(one => one.id))
  const now = (await read($, runners)).filter(one => ids.has(one.id))
  const lines = [statusText(t, now, await $.clock.now())]
  if (parts.length < count) {
    lines.push(t.fewerParts(parts.length))
  }
  if (git.stdout.trim() !== '') {
    lines.push(t.uncommitted)
  }
  return lines.join('\n\n')
}

const stop = async ($: EngineInterface, id?: number) => {
  const t = await texts($)
  const list = await read($, runners)
  if (id !== undefined && !list.some(one => one.id === id)) return t.noRunner(id)
  const targets = list.filter(one => one.status === 'running' && (id === undefined || one.id === id))
  if (targets.length === 0) return id === undefined ? t.noneRunning : t.notRunning(id)

  const lines = await Promise.all(
    targets.map(async runner => {
      // Marked first, so the end of its turn is not read as a failure.
      await patch($, runner.id, { status: 'stopped', endedAt: await $.clock.now() })
      const answer = await $.tool
        .call({ tool: 'TaskStop', task_id: runner.agentId! })
        .catch((error: unknown) => ({ deny: String(error) }))
      if (answer.deny !== undefined) {
        await update($, runners, all =>
          all.map(one =>
            one.id === runner.id && one.status === 'stopped'
              ? { ...one, status: 'running' as const, endedAt: undefined }
              : one,
          ),
        )
        return t.stopFailed(runner.id, answer.deny)
      }
      await tidy($, runner.id)
      const after = (await read($, runners)).find(one => one.id === runner.id)
      const hasChanges = ((await read($, files))[runner.id]?.changes.length ?? 0) > 0
      const own = after?.isIsolated && hasChanges ? after.cwd : undefined
      return t.stopped(runner.id, after?.worktree?.path ?? own)
    }),
  )
  return lines.join('\n')
}

/** Removes the worktrees in `.claude/worktrees/` that hold nothing to lose. */
const sweep = async ($: EngineInterface) => {
  const cwd = await $.session.cwd()
  const report = await clean(
    {
      git: (folder, args) => gitIn($, folder, args),
      realPath: path =>
        $.fs.stat(path, { resolve: true }).then(
          one => one.realPath,
          () => undefined,
        ),
      here: async () => [await $.session.cwd(), await $.session.root()],
      busy: async () => {
        const agents = (await $.agent.list())
          .filter(one => !['completed', 'failed', 'killed'].includes(one.status))
          .map(one => one.cwd)
        const own = (await read($, runners))
          .filter(isActive)
          .flatMap(one => one.worktree?.path ?? one.cwd ?? [])
        return [...agents, ...own]
      },
      now: () => $.clock.now(),
    },
    cwd,
  )
  if ('verdicts' in report) {
    const gone = new Set(report.verdicts.filter(one => one.reason.kind === 'removed').map(one => one.path))
    await update($, runners, list =>
      list.map(one => (one.worktree && gone.has(one.worktree.path) ? { ...one, worktree: undefined } : one)),
    )
  }
  return cleanText(await texts($), report)
}

/** The limits that the pace of the readings would use up before they start over. */
const limitWarnings = (
  t: Texts,
  limits: Spending['limits'],
  readings: Parameters<typeof timeLeft>[0],
  now: number,
): string[] =>
  limits.flatMap(({ kind, resetsAt }) => {
    const resetsIn = resetsAt === undefined ? undefined : Date.parse(resetsAt) - now
    const left = timeLeft(readings, kind)
    return left !== undefined && (resetsIn === undefined || left < resetsIn)
      ? [t.runsOut(t.limits[kind] ?? kind, span(left))]
      : []
  })

const isDone = (result: { deny?: string; isError?: true }) =>
  result.deny === undefined && !result.isError

/** What the approvals a command needs stand for; nothing when any of them is unclear. */
const approvalsFor = async ($: EngineInterface, runner: Runner, line: string) => {
  const cwd = runner.worktree?.path ?? runner.cwd
  const found = readRememberable(line)
  if (!found || !cwd) return undefined
  const git = async (args: readonly string[]) => {
    const { exitCode, stdout, isStdoutTruncated } = await gitIn($, cwd, args)
    return exitCode === 0 && !isStdoutTruncated ? stdout : undefined
  }
  const keys: string[] = []
  for (const one of found.needs) {
    const key = await approvalOf(one, git)
    if (key === undefined) return undefined
    keys.push(key)
  }
  return { keys, session: await $.session.id(), alone: found.isAlone ? found.needs[0] : undefined }
}

/** Notes the file a runner just read or wrote; what it changes there, git tells. */
const note = async (
  $: EngineInterface,
  agentId: string | undefined,
  action: Lately['action'],
  file: string,
) => {
  if (!agentId) return
  const runner = (await read($, runners)).find(one => one.agentId === agentId)
  const folder = runner?.worktree?.path ?? runner?.cwd
  const path = folder === undefined ? undefined : within(folder, file)
  if (!runner || !path) return
  await update($, files, all => {
    const { reads, changes, writes = [] } = all[runner.id] ?? { reads: [], changes: [] }
    const isWritten = action === 'wrote' && !writes.includes(path) && writes.length < MOST_FILES
    const isNew = action === 'read' && !reads.includes(path) && reads.length < MOST_FILES
    return {
      ...all,
      [runner.id]: {
        reads: isNew ? [...reads, path] : reads,
        writes: isWritten ? [...writes, path] : writes,
        changes,
        lately: { action, path },
      },
    }
  })
}

const SIGN = { added: '+', removed: '−', same: ' ' } as const

const changeText = (
  t: Texts,
  { kind, added, removed }: { kind: keyof Texts['file']; added?: number; removed?: number },
) => `${t.file[kind]}${added === undefined ? '' : ` +${added} −${removed}`}`

/** The warning that runners changed the same file, when some did. */
const conflictText = async ($: EngineInterface, t: Texts) => {
  const found = conflicts(current(await read($, runners)), await read($, files))
  const [first] = found
  return first && t.conflict(first.path, first.ids, found.length - 1)
}

/** The person's language, mode and layout, as they last chose them. */
const recall = async ($: EngineInterface) => {
  const stored = await $.store.get('language')
  if (stored === 'en' || stored === 'es') await update($, language, () => stored)
  const delegating = await $.store.get('auto')
  if (typeof delegating === 'boolean') await update($, auto, () => delegating)
  const arranged = await $.store.get('layout')
  if (arranged === 'list' || arranged === 'tree') await update($, layout, () => arranged)
}

export const register: Register = (on, options) => {
  const max = Number(options.maxRunners ?? 10)
  /** The worktrees the engine just made for subagents about to start, by their id. */
  const copies = new Map<string, { path: string; revision?: string }>()
  /**
   * What was allowed in this session. Kept in these variables alone, so that
   * a reload, a restart and a resumed session begin with nothing.
   */
  const allowed = new Set<string>()
  let allowedIn: string | undefined
  /** The brake's open questions that may be remembered, by the call's id. */
  const asked = new Map<string, { command: string; key: string; session: string }>()
  const forget = () => {
    allowed.clear()
    allowedIn = undefined
    asked.clear()
  }

  on('session.start', async ($, e, next) => {
    await recall($)
    const t = await texts($)
    await $.command.register({
      name: 'runners',
      description: t.description,
    })
    await $.tool.register(progressSpec)
    void refresh($).catch(() => {})
    void naming($).catch(() => {})
    // A reload drops the timer while the runners go on.
    if ((await read($, runners)).some(isActive)) watch($)
    return next(e)
  })

  // `/clear` and a resume end the session, though the process goes on.
  on('session.end', (_, e, next) => {
    forget()
    return next(e)
  })

  // `/clear` empties the state and fires no `session.start`.
  on('classic.SessionStart', async ($, e, next) => {
    if (e.source !== 'compact') forget()
    const result = await next(e)
    if (e.source === 'clear') {
      await recall($)
      void refresh($).catch(() => {})
      void naming($).catch(() => {})
    }
    return result
  })

  on('command.run', { command: 'runners' }, async ($, e) => {
    const command = parse(e.args)
    const t = await texts($)
    switch (command.kind) {
      case 'help':
        return { text: t.help }
      case 'error':
        return { text: `${t.usage[command.error]}\n\n${t.help}` }
      case 'status': {
        await refresh($)
        await naming($).catch(() => {})
        const name = await read($, sessionName)
        return {
          text: [
            name !== '' && `${t.thisSession} ${name}`,
            statusText(t, await read($, runners), await $.clock.now()),
            await conflictText($, t),
          ]
            .filter(Boolean)
            .join('\n\n'),
        }
      }
      case 'panel': {
        await update($, view, one => ({ ...one, open: undefined, file: undefined }))
        const { isPlaced } = await openPanel($)
        return { text: isPlaced ? t.panelOpened : t.panelMissing }
      }
      case 'language':
        await speak($, command.language)
        return { text: (await texts($)).language }
      case 'auto':
        await update($, auto, () => command.isOn)
        await $.store.set('auto', command.isOn)
        return { text: command.isOn ? t.autoOn : t.autoOff }
      case 'stop':
        return { text: await stop($, command.id) }
      case 'clean':
        // A git or engine failure here must say so, never look like a clean run.
        return {
          text: await sweep($).catch((error: unknown) =>
            t.clean.failed(error instanceof Error ? error.message : String(error)),
          ),
        }
      case 'launch':
        return {
          text: await launch($, command.count, command.task, max),
        }
    }
  })

  on('command.run', { command: 'rename' }, async ($, e, next) => {
    const result = await next(e)
    await naming($).catch(() => {})
    return result
  })

  // In automatic mode Claude is told to hand its work to subagents.
  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)
    if (!e.tools.includes('Agent') || !(await read($, auto))) return result
    return {
      sections: [
        ...result.sections,
        { id: 'orchestrator-runners:delegate', text: DELEGATE_SECTION, scope: 'session' as const },
      ],
    }
  })

  // Where the engine isolates a subagent, it says so here, before the start ends.
  on('vcs.isolate', async ($, e, next) => {
    const made = await next(e)
    // `from` itself as the path isolates in place: a shared folder, not a copy.
    if (e.agentId !== undefined && made.deny === undefined && made.path !== e.from) {
      copies.set(e.agentId, { path: made.path, revision: made.revision })
    }
    return made
  })

  // Every subagent Claude starts shows in the panel; `/runners` lists its own.
  on('agent.spawn', async ($, e, next) => {
    if (next.origin.plugin === 'orchestrator-runners') return next(e)
    // A resumed or forked run keeps the prompt it has.
    const isAsked = !e.resume && !e.fork && !e.workflow
    const agent = await next(isAsked ? { ...e, prompt: `${e.prompt}\n\n${PROGRESS_REQUEST}` } : e)
    if (agent.deny !== undefined || !agent.agentId) return agent
    const { agentId, model } = agent
    await (async () => {
      const copy = copies.get(agentId)
      copies.delete(agentId)
      // Where the engine says it works: a worktree of its own, else a shared folder.
      const listed = (await $.agent.list().catch(() => [])).find(one => one.id === agentId)?.cwd
      const here = listed ?? copy?.path ?? e.cwd ?? (await $.session.cwd())
      const top = await gitIn($, here, ['rev-parse', '--show-toplevel', 'HEAD'])
      const [root, head] = top.exitCode === 0 ? top.stdout.trim().split('\n') : []
      const startedAt = await $.clock.now()
      const title = e.description || e.subagentType
      await update($, runners, list =>
        track(list, {
          agentId,
          model,
          title,
          startedAt,
          cwd: root || here,
          // The commit the copy started from, though it may have committed since.
          base: copy?.revision ?? head,
          ...(copy && { isIsolated: true as const }),
        }),
      )
      await update($, shownAt, () => startedAt)
      watch($)
      // The panel is a view: failing to list one must not undo its start.
    })().catch(() => {})
    return agent
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (!e.agentId) {
      void refresh($).catch(() => {})
      // The name is set from the first messages, so it is read after each turn.
      await naming($).catch(() => {})
      return result
    }
    const runner = (await read($, runners)).find(one => one.agentId === e.agentId)
    if (!runner || runner.status === 'stopped') return result
    await refresh($)
    await patch($, runner.id, {
      status: e.reason === 'answer' ? 'done' : e.reason === 'aborted' ? 'stopped' : 'failed',
      note: e.answer || undefined,
      endedAt: await $.clock.now(),
    })
    await tidy($, runner.id)
    return result
  })

  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    const result = await next(e)
    if (isDone(result)) await note($, e.agentId, 'read', e.file_path).catch(() => {})
    return result
  })
  on('tool.call', { tool: 'Edit' }, async ($, e, next) => {
    const result = await next(e)
    if (isDone(result)) await note($, e.agentId, 'wrote', e.file_path).catch(() => {})
    return result
  })
  on('tool.call', { tool: 'Write' }, async ($, e, next) => {
    const result = await next(e)
    if (isDone(result)) await note($, e.agentId, 'wrote', e.file_path).catch(() => {})
    return result
  })

  // Only the runners report; the main conversation never sees the tool.
  on('tool.offer', { tool: /^mcp__orchestrator-runners__progress$/ }, async ($, e, next) =>
    e.agentId === undefined ? { isOffered: false } : next(e),
  )
  // Answered here, it asks for no permission: it changes nothing but the panel.
  on('tool.call', { tool: /^mcp__orchestrator-runners__progress$/ }, async ($, e) => {
    const progress = readProgress(e as { done?: unknown; total?: unknown })
    if (!progress) return { deny: 'Use whole numbers: 0 <= done <= total, and total from 1 to 99.' }
    await update($, runners, list =>
      list.map(one =>
        e.agentId !== undefined && one.agentId === e.agentId ? { ...one, progress } : one,
      ),
    )
    return { result: 'Noted.' }
  })

  // The brake: such a command of a runner is the person's to allow, in any mode.
  if (options.brake !== false) {
    const isRemembering = options.brakeRemember !== false
    on('tool.check', { tool: /^(Bash|Monitor)$/ }, async ($, e, next) => {
      const verdict = await next(e)
      if (e.agentId === undefined || verdict.decision === 'deny') return verdict
      const { command, dangerouslyDisableSandbox, run_in_background } = e.input as Record<string, unknown>
      const danger = typeof command === 'string' ? dangerOf(command) : undefined
      if (typeof command !== 'string' || !danger) return verdict
      const runner = (await read($, runners)).find(one => one.agentId === e.agentId)
      if (!runner) return verdict
      const found = isRemembering && !dangerouslyDisableSandbox
        // What cannot be told is asked, as any other danger.
        ? await approvalsFor($, runner, command).catch(() => undefined)
        : undefined
      if (found && found.session === allowedIn && found.keys.every(key => allowed.has(key))) return verdict
      const t = await texts($)
      const reason = t.brake(runner.id, runner.title, t.dangers[danger])
      // How a command left in the background ends is not known here.
      const isWaitedFor = e.tool === 'Bash' && !run_in_background
      if (!found?.alone || !isWaitedFor || e.tool_use_id === undefined) return { decision: 'ask', reason }
      asked.set(e.tool_use_id, { command, key: found.keys[0]!, session: found.session })
      return { decision: 'ask', reason: `${reason}. ${t.brakeRemembers(found.alone)}` }
    }).catch(($, e, next) => (e.agentId === undefined ? next(e) : { decision: 'deny' }))

    if (isRemembering) {
      // It fires only for a call that was allowed, with the command as allowed.
      on('tool.run', { tool: 'Bash' }, async ($, e, next) => {
        const question = asked.get(e.tool_use_id)
        asked.delete(e.tool_use_id)
        const result = await next(e)
        if (!question || !isDone(result) || e.command !== question.command || e.dangerouslyDisableSandbox) return result
        const { interrupted, backgroundTaskId } = (result.result ?? {}) as Record<string, unknown>
        if (interrupted || backgroundTaskId) return result
        const session = await $.session.id()
        if (session !== question.session) return result
        if (allowedIn !== session) allowed.clear()
        allowedIn = session
        allowed.add(question.key)
        return result
      })
      // A question refused, or left with no answer, ends with its call.
      on('tool.call', { tool: 'Bash' }, async (_, e, next) => {
        try {
          return await next(e)
        } finally {
          asked.delete(e.tool_use_id)
        }
      })
    }
  }

  on('ui.close', async ($, e, next) => {
    const result = await next(e)
    if (e.id === PANE) {
      await update($, view, one => ({ ...one, open: undefined, file: undefined }))
    }
    return result
  })

  // Only the moving mark has a still one to stand in for it.
  on('ui.fault', async ($, e, next) => {
    if (e.element.startsWith(SPINNER_KEY)) await update($, isStill, () => true)
    return next(e)
  })

  // The main panel: always above the prompt, with or without runners.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const elements = $.ui.resolve(e)
    const { Box, Button, Text } = elements
    // Only the terminal and the desktop app draw a surface module.
    const isDrawn = e.surface === 'terminal' || e.surface === 'desktop'
    const Client = isDrawn && 'Client' in elements && !(await read($, isStill)) ? elements.Client : undefined
    const isTerminal = e.surface === 'terminal'
    const bordered = (content: RenderChildren) => (
      <Box flexDirection="column" borderStyle="round" borderColor={BLUE} paddingX={1}>
        {content}
      </Box>
    )
    const bare = (content: RenderChildren) => <Box flexDirection="column">{content}</Box>
    /**
     * The frames for `fixed` rows of header and a page under it: `frame` is the
     * panel's, `place` the one of where the runners go. `room` is what is left
     * for the page, and `width` and `inner` the columns within each.
     */
    const fit = (fixed: number, needed: (room: number) => number) => {
      // Only the terminal has its rows counted.
      // Not `maxRows`: Claude Code may draw a row of its own in the band.
      const { bodyRows } = e.props.scroll
      const frames = isTerminal ? framesFor(bodyRows, fixed, needed) : 2
      const width = e.props.bodyColumns - (frames > 0 ? FRAME_COLUMNS : 0)
      return {
        room: isTerminal ? bodyRows - fixed - frames * FRAME_ROWS : 40,
        width,
        inner: width - (frames > 1 ? FRAME_COLUMNS : 0),
        frame: frames > 0 ? bordered : bare,
        place: frames > 1 ? bordered : bare,
      }
    }
    const chosen = await read($, language)
    const t = textFor(chosen)
    const languageSwitch = (
      <Button key="language" onPress={() => speak($, chosen === 'en' ? 'es' : 'en')}>
        <Text bold={chosen === 'en'} dimColor={chosen !== 'en'}>EN</Text>
        {' | '}
        <Text bold={chosen === 'es'} dimColor={chosen !== 'es'}>ES</Text>
      </Button>
    )
    const name = await read($, sessionName)
    const nameRows = name === '' ? 0 : 1
    const nameLine = name !== '' && (
      <Box gap={1}>
        <Box flexShrink={0}>
          <Text dimColor>{t.thisSession}</Text>
        </Box>
        <Text bold color={BLUE} wrap="truncate-end">
          {name}
        </Text>
      </Box>
    )
    const list = await read($, runners)
    const now = await read($, shownAt)
    const isTree = (await read($, layout)) === 'tree'
    const { usd, limits, model } = await read($, spending)
    const readings = await read($, samples)
    const sum = totals(list, now)
    const limitText =
      limits.length > 0 &&
      t.allLimits(
        limits
          .map(one => `${t.limitNames[one.kind] ?? one.kind} ${Math.round(one.percentUsed)}%`)
          .join(' · '),
      )
    const costs = <Button key="costs" hotkey="c" label={t.costs} onPress={() => show($, {})} />
    const layoutSwitch = (
      <Button
        key="layout"
        hotkey="v"
        label={isTree ? t.list : t.tree}
        onPress={() => arrange($, isTree ? 'list' : 'tree')}
      />
    )
    if (list.length === 0) {
      const { frame, place } = fit(nameRows + 1, () => 1)
      return frame(
        <Box flexDirection="column">
          {nameLine}
          <Box justifyContent="space-between" gap={2}>
            <Text dimColor wrap="truncate-end">
              {[usd !== undefined && t.session(dollars(t, usd)), limitText].filter(Boolean).join(' · ')}
            </Text>
            <Box gap={1} flexShrink={0}>
              {costs}
              {languageSwitch}
            </Box>
          </Box>
          {place(
            <Text bold wrap="truncate-end">
              {t.none}
            </Text>,
          )}
        </Box>,
      )
    }

    const shown = await read($, view)
    const shared = new Set(conflicts(current(list), await read($, files)).map(one => one.path))
    const tokenPace = sum.active > 0 ? perMinute(readings, 'tokens', now) : undefined
    const warnings = [
      await conflictText($, t),
      ...(sum.active > 0 ? limitWarnings(t, limits, readings, now) : []),
    ].filter(Boolean)
    const effortColumns = list.some(one => one.effort !== undefined) ? EFFORT_COLUMNS + 1 : 0
    // As wide as their widest text, on every page, so that no row is pushed aside.
    const widest = (least: number, text: (runner: Runner) => string) =>
      Math.max(least, ...list.map(one => text(one).length))
    const modelText = ({ model: name }: Runner) => (name === undefined ? '' : modelShort(name))
    const tokensText = (runner: Runner) => (runner.tokens === undefined ? '' : tokens(t, runner.tokens))
    const timeText = (runner: Runner) => elapsed((runner.endedAt ?? now) - runner.startedAt)
    const usdText = (runner: Runner) => (runner.usd === undefined ? '' : dollars(t, runner.usd))
    const modelColumns = widest(LEAST.model, modelText)
    const tokensColumns = widest(LEAST.tokens, tokensText)
    const timeColumns = widest(LEAST.time, timeText)
    const usdColumns = widest(LEAST.usd, usdText)
    /** The model's short name and its effort; the opened runner shows them whole. */
    const modelCell = (runner: Runner) => (
      <Box mono flexShrink={0}>
        <Text dimColor>
          {modelText(runner).padEnd(modelColumns)}
          {effortColumns > 0 &&
            ` ${runner.effort === undefined ? '' : shortEffort(runner.effort)}`.padEnd(effortColumns)}
        </Text>
      </Box>
    )
    /** Tokens, time and cost, each in a column of its own. */
    const figures = (runner: Runner, isTimed: boolean) => (
      <Box mono flexShrink={0}>
        <Text>
          {[
            tokensText(runner).padStart(tokensColumns),
            ...(isTimed ? [timeText(runner).padStart(timeColumns)] : []),
            usdText(runner).padStart(usdColumns),
          ].join(' ')}
        </Text>
      </Box>
    )
    /**
     * The title's columns beside `others`, and whether the rows show their time: one
     * answer for all of them. `spare` columns are left free while the title can give them.
     */
    const titled = (inside: number, others: number, spare: number) => {
      const free = inside - others - tokensColumns - usdColumns - 1
      const withTime = free - timeColumns - 1
      // Only the terminal has its columns counted.
      const isTimed = !isTerminal || withTime >= TITLE_WITH_TIME
      const exact = isTimed ? withTime : free
      return { isTimed, exact, columns: Math.max(1, exact, Math.min(12, exact + spare)) }
    }
    /** The mark of a runner's status; the one of a runner at work moves where it can. */
    const mark = (runner: Runner) =>
      Client && runner.status === 'running' ? (
        <Box mono flexShrink={0} width={1}>
          <Client key={`${SPINNER_KEY}${runner.id}`} module="./spinner.tsx" props={{ color: BLUE }} width={1} height={1} />
        </Box>
      ) : (
        <Box flexShrink={0}>
          <Text color={COLOR[runner.status]}>{t.status[runner.status].slice(0, 1)}</Text>
        </Box>
      )

    const rows = isTree ? branches(inOrder(list), await read($, files), shown.expanded) : []
    const [count, most] = isTree ? [rows.length, TREE_PAGE] : [list.length, PAGE]
    // A whole page, with its buttons when there are more; the tree also tops it with a row.
    const pageRows = Math.min(count, most) + (count > most ? 1 : 0)
    // The name, the counts, the totals and the warnings stand above the page.
    const { room, width, inner, frame, place } = fit(nameRows + 2 + warnings.length, left =>
      isTree && left >= ROOT_ROOM ? pageRows + 1 : pageRows,
    )
    // A single row for the page is a runner's: the first page, and no buttons.
    const isPagerShown = room > 1
    const turned = (at: number) => (isPagerShown ? at : 0)

    /** Both buttons stay on every page: one that went would take the keyboard with it. */
    const pager = ({ page, pages }: { page: number; pages: number }, key: 'page' | 'treePage') =>
      isPagerShown &&
      pages > 1 && (
        <Box gap={2}>
          <Button
            key="previous"
            hotkey="p"
            label={t.previous}
            dimColor={page === 0}
            onPress={() => update($, view, one => ({ ...one, [key]: Math.max(0, page - 1) }))}
          />
          <Text dimColor>{t.page(page + 1, pages)}</Text>
          <Button
            key="next"
            hotkey="n"
            label={t.next}
            dimColor={page === pages - 1}
            onPress={() => update($, view, one => ({ ...one, [key]: Math.min(pages - 1, page + 1) }))}
          />
        </Box>
      )
    const summary = [totalsText(t, sum), limitText].filter(Boolean).join(' · ')
    const paceText = tokenPace !== undefined && t.perMinute(tokens(t, Math.round(tokenPace)))
    // Whole or not at all: the costs show it too.
    const isPaceShown =
      paceText && summary.length + paceText.length + t.costs.length + 9 <= width
    const head = (
      <Box flexDirection="column">
        {nameLine}
        <Box justifyContent="space-between" gap={2}>
          <Text bold wrap="truncate-end">
            {t.counts(sum.active, sum.ended, sum.failed)}
          </Text>
          <Box gap={1} flexShrink={0}>
            {sum.active > 0 && <Button key="stop-all" label={t.stopAll} onPress={() => stop($)} />}
            {layoutSwitch}
            {languageSwitch}
          </Box>
        </Box>
        <Box justifyContent="space-between" gap={2}>
          <Text wrap="truncate-end">
            {isPaceShown ? `${summary} · ${paceText}` : summary}
          </Text>
          <Box flexShrink={0}>{costs}</Box>
        </Box>
        {warnings.map(text => (
          <Text color="warning" wrap="truncate-end">
            {text}
          </Text>
        ))}
      </Box>
    )
    // Every row keeps the width of its button, so that the columns line up.
    const stopColumns = sum.active > 0 ? t.stop.length + 4 : 0
    const barColumns = isTerminal && inner < 100 ? 6 : BAR_COLUMNS
    const bar = (runner: Runner) => (
      <Box mono flexShrink={0}>
        <Text color={COLOR[runner.status]}>{'█'.repeat(filled(runner, barColumns))}</Text>
        <Text dimColor>{'░'.repeat(barColumns - filled(runner, barColumns))}</Text>
      </Box>
    )

    if (isTree) {
      // The orchestrator's row gives way when the page fits only without it.
      const hasRoot = room >= ROOT_ROOM && room !== pageRows
      const paged = pageOf(
        rows,
        turned(shown.treePage),
        fitting(rows.length, room - (hasRoot ? 1 : 0), TREE_PAGE),
      )
      // The branch, the mark, the arrow and the gaps take twelve.
      const { isTimed, columns: titleColumns } = titled(inner, stopColumns + modelColumns + effortColumns + 12, 4)
      return frame(
        <Box flexDirection="column">
          {head}
          {place(
            <Box flexDirection="column">
              {hasRoot && (
                <Box gap={1}>
                  <Text bold>{t.orchestrator}</Text>
                  {model !== undefined && <Text dimColor>{modelShort(model)}</Text>}
                </Box>
              )}
              {paged.items.map(branch => {
                const { runner } = branch
                const lines = (
                  <Box mono flexShrink={0}>
                    <Text dimColor>{branch.lines}</Text>
                  </Box>
                )
                if (branch.row === 'lately') {
                  return (
                    <Box>
                      {lines}
                      <Box gap={1}>
                        {bar(runner)}
                        <Text dimColor wrap="truncate-end">
                          {t.lately[branch.lately.action]} {branch.lately.path}
                        </Text>
                      </Box>
                    </Box>
                  )
                }
                if (branch.row === 'empty') {
                  return (
                    <Box>
                      {lines}
                      <Text dimColor>{isActive(runner) ? t.noFiles : t.noFilesEnded}</Text>
                    </Box>
                  )
                }
                if (branch.row === 'file') {
                  const { file } = branch
                  return (
                    <Box justifyContent="space-between" gap={2}>
                      <Box>
                        {lines}
                        {file.kind === 'read' ? (
                          <Text dimColor wrap="truncate-end">
                            {file.path}
                          </Text>
                        ) : (
                          <Button
                            key={`file-${runner.id}-${file.path}`}
                            plain
                            onPress={() => show($, { open: runner.id, file: file.path })}
                          >
                            <Text color={shared.has(file.path) ? 'warning' : undefined}>
                              {cut(file.path, Math.max(12, inner - 28))}
                            </Text>
                          </Button>
                        )}
                      </Box>
                      <Box flexShrink={0}>
                        <Text dimColor={file.kind === 'read'}>{changeText(t, file)}</Text>
                      </Box>
                    </Box>
                  )
                }
                return (
                  <Box justifyContent="space-between" gap={1}>
                    <Box>
                      {lines}
                      {mark(runner)}
                      <Text> </Text>
                      <Button
                        key={`unfold-${runner.id}`}
                        plain
                        label={branch.isExpanded ? '▾' : '▸'}
                        onPress={async () => {
                          await update($, view, one => ({
                            ...one,
                            expanded: branch.isExpanded
                              ? one.expanded.filter(id => id !== runner.id)
                              : [...one.expanded, runner.id],
                          }))
                          await scan($, runner.id)
                        }}
                      />
                      <Text> </Text>
                      <Button key={`open-${runner.id}`} plain onPress={() => show($, { open: runner.id })}>
                        <Text inverse={runner.id === shown.open}>
                          {cut(`${runner.id} ${runner.title}`, titleColumns)}
                        </Text>
                      </Button>
                    </Box>
                    <Box gap={1} flexShrink={0}>
                      {modelCell(runner)}
                      {figures(runner, isTimed)}
                      <Box width={isTerminal ? stopColumns : undefined}>
                        {runner.status === 'running' && (
                          <Button key={`stop-${runner.id}`} label={t.stop} onPress={() => stop($, runner.id)} />
                        )}
                      </Box>
                    </Box>
                  </Box>
                )
              })}
              {pager(paged, 'treePage')}
            </Box>,
          )}
        </Box>
      )
    }

    const paged = pageOf(inOrder(list), turned(shown.page), fitting(list.length, room, PAGE))
    // The mark and the gaps take ten.
    const rest = stopColumns + 10
    const whole = titled(inner, rest + barColumns + modelColumns + effortColumns, 4)
    // In a very narrow terminal the bar goes, then the model, so that no row overflows.
    const isBarShown = whole.exact >= LEAST_TITLE
    const isModelShown =
      isBarShown || titled(inner, rest + modelColumns + effortColumns, 4).exact >= LEAST_TITLE
    const { isTimed, columns: titleColumns } = isBarShown
      ? whole
      : titled(inner, rest + (isModelShown ? modelColumns + effortColumns : 0), 4)
    return frame(
      <Box flexDirection="column">
        {head}
        {place(
          <Box flexDirection="column" rowGap={isTerminal ? 0 : 1}>
            {paged.items.map(runner => (
              <Box justifyContent="space-between" gap={1}>
                <Box gap={1}>
                  {mark(runner)}
                  <Button
                    key={`open-${runner.id}`}
                    plain
                    onPress={() => show($, { open: runner.id })}
                  >
                    <Text inverse={runner.id === shown.open}>{cut(`${runner.id} ${runner.title}`, titleColumns)}</Text>
                  </Button>
                </Box>
                <Box gap={1} flexShrink={0}>
                  {isModelShown && modelCell(runner)}
                  {isBarShown && bar(runner)}
                  {figures(runner, isTimed)}
                  <Box width={isTerminal ? stopColumns : undefined}>
                    {runner.status === 'running' && (
                      <Button key={`stop-${runner.id}`} label={t.stop} onPress={() => stop($, runner.id)} />
                    )}
                </Box>
              </Box>
            </Box>
          ))}
          {pager(paged, 'page')}
        </Box>,
        )}
      </Box>
    )
  })

  // Beside it, what the person opened: one runner, or the costs.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const t = await texts($)
    const list = await read($, runners)
    const now = await read($, shownAt)
    const shown = await read($, view)
    const isTerminal = e.surface === 'terminal'
    const closeButton = (
      <Button key="close" hotkey="x" label={t.close} onPress={() => closePanel($)} />
    )
    /**
     * The pressed button goes with the old view, and the keyboard with it: the pane
     * takes it back, on a button of the new view.
     */
    const go = async (change: Partial<View>, key: string) => {
      await update($, view, one => ({ ...one, ...change }))
      void $.ui
        .open({ id: PANE, title: 'Runners', focus: true, rows: paneRows('file' in change ? change.file : shown.file) })
        .then(() => $.ui.focus({ requestId: PANE, key }))
        .catch(() => {})
    }
    /** Previous and next, for a list of more than one page. */
    const pager = ({ page, pages }: { page: number; pages: number }, key: 'filePage' | 'linePage') =>
      pages > 1 && (
        <Box gap={2}>
          {page > 0 && (
            <Button key="previous" hotkey="p" label={t.previous} onPress={() => go({ [key]: page - 1 }, page > 1 ? 'previous' : 'next')} />
          )}
          <Text dimColor>{t.page(page + 1, pages)}</Text>
          {page < pages - 1 && (
            <Button key="next" hotkey="n" label={t.next} onPress={() => go({ [key]: page + 1 }, page < pages - 2 ? 'next' : 'previous')} />
          )}
        </Box>
      )

    const shared = new Set(conflicts(current(list), await read($, files)).map(one => one.path))
    const opened = list.find(one => one.id === shown.open)
    if (opened) {
      const touched = (await read($, files))[opened.id]
      const file = touched?.changes.find(one => one.path === shown.file)
      if (file) {
        const latest = await read($, diff)
        const isRead = latest?.id === opened.id && latest.path === file.path
        const lineRows = isTerminal ? Math.max(4, e.props.scroll.bodyRows - 4) : 40
        const columns = Math.max(20, e.props.bodyColumns - 7)
        const rows = pageOf(
          wrapLines((isRead && latest.lines) || [], columns),
          shown.linePage,
          lineRows,
        )
        return (
          <Box flexDirection="column">
            <Box justifyContent="space-between" gap={2}>
              <Button
                key="back"
                hotkey="b"
                label={t.back}
                onPress={() => go({ file: undefined }, `file-${file.path}`)}
              />
              <Box flexShrink={0}>{closeButton}</Box>
            </Box>
            <Box justifyContent="space-between" gap={2}>
              <Text bold wrap="truncate-start">
                {file.path}
              </Text>
              <Box flexShrink={0}>
                <Text>{changeText(t, file)}</Text>
              </Box>
            </Box>
            <Text dimColor wrap="truncate-end">
              {opened.id} {opened.title}
            </Text>
            {rows.items.length === 0 && (
              <Text dimColor>
                {!isRead ? t.loading : latest.lines === undefined ? t.diffFailed : t.noLines}
              </Text>
            )}
            {rows.items.length > 0 && (
              <Box mono flexDirection="column">
                {rows.items.map(({ kind, at, text }) =>
                  kind === 'gap' ? (
                    <Text dimColor>{'   ⋯'}</Text>
                  ) : (
                    <Text
                      color={kind === 'added' ? 'success' : kind === 'removed' ? 'error' : undefined}
                      dimColor={kind === 'same'}
                      wrap="truncate-end"
                    >
                      {`${String(at ?? '').padStart(4)} ${SIGN[kind]} ${text}`}
                    </Text>
                  ),
                )}
              </Box>
            )}
            {pager(rows, 'linePage')}
          </Box>
        )
      }
      const note = opened.status === 'failed' ? opened.note?.split('\n')[0] : undefined
      const known = facts(t, opened, now)
      // Beside the conversation the pane may be too narrow for them on one line.
      const isNarrow =
        isTerminal && known.length + t.status[opened.status].length + 2 > e.props.bodyColumns
      // What it changed comes first: a low pane shows few files at a time.
      const all = touched
        ? [...tree({ ...touched, reads: [] }), ...tree({ reads: touched.reads.filter(path => !touched.changes.some(one => one.path === path)), changes: [] })]
        : []
      // In a low pane the files matter more; `/runners status` shows the path too.
      const folder = opened.worktree?.path ?? (opened.isIsolated ? opened.cwd : undefined)
      const isPathShown = folder !== undefined && (!isTerminal || e.props.scroll.bodyRows >= 9)
      const taken = 3 + [note !== undefined, isNarrow, isPathShown].filter(Boolean).length
      const room = isTerminal ? e.props.scroll.bodyRows - taken : 20
      const lines = pageOf(all, shown.filePage, fitting(all.length, room, 40))
      return (
        <Box flexDirection="column">
          <Box justifyContent="space-between" gap={2}>
            <Text bold wrap="truncate-end">
              {opened.id} {opened.title}
            </Text>
            <Box gap={1} flexShrink={0}>
              {opened.status === 'running' && (
                <Button key={`stop-${opened.id}`} label={t.stop} onPress={() => stop($, opened.id)} />
              )}
              {closeButton}
            </Box>
          </Box>
          <Box justifyContent="space-between" gap={2}>
            <Text wrap="wrap">{known}</Text>
            <Box flexShrink={0}>
              <Text color={COLOR[opened.status]}>{t.status[opened.status]}</Text>
            </Box>
          </Box>
          <Box gap={1}>
            <Text>{t.progress}</Text>
            <Box mono flexShrink={0}>
              <Text color={COLOR[opened.status]}>{'█'.repeat(filled(opened, BAR_COLUMNS))}</Text>
              <Text dimColor>{'░'.repeat(BAR_COLUMNS - filled(opened, BAR_COLUMNS))}</Text>
            </Box>
            {opened.progress && (
              <Text>
                {opened.progress.done}/{opened.progress.total}
              </Text>
            )}
            <Text dimColor>·</Text>
            <Text>{t.burn}</Text>
            <Box mono flexShrink={0}>
              <Text color={isActive(opened) ? BLUE : 'inactive'}>
                {spark(opened.pace ?? [], PACE_COLUMNS).trimStart() || '–'}
              </Text>
            </Box>
          </Box>
          {isPathShown && (
            <Text dimColor wrap="truncate-start">
              {folder}
            </Text>
          )}
          {note !== undefined && (
            <Text color="error" wrap="truncate-end">
              {note}
            </Text>
          )}
          {lines.items.length === 0 && (
            <Text dimColor>{isActive(opened) ? t.noFiles : t.noFilesEnded}</Text>
          )}
          {lines.items.map(line =>
            'folder' in line ? (
              <Text wrap="truncate-start">{line.folder}</Text>
            ) : (
              <Box justifyContent="space-between" gap={2} paddingLeft={line.isNested ? 2 : 0}>
                {line.kind === 'read' ? (
                  <Text dimColor wrap="truncate-end">
                    {line.name}
                  </Text>
                ) : (
                  <Button
                    key={`file-${line.path}`}
                    plain
                    onPress={async () => {
                      await go({ file: line.path, linePage: 0 }, 'back')
                      await readShown($, opened.id)
                    }}
                  >
                    <Text color={shared.has(line.path) ? 'warning' : undefined}>
                      {cut(line.name, Math.max(12, e.props.bodyColumns - 26))}
                    </Text>
                  </Button>
                )}
                <Box flexShrink={0}>
                  <Text dimColor={line.kind === 'read'}>{changeText(t, line)}</Text>
                </Box>
              </Box>
            ),
          )}
          {pager(lines, 'filePage')}
        </Box>
      )
    }

    const sum = totals(list, now)
    const readings = await read($, samples)
    const { usd, limits } = await read($, spending)
    const isWorking = sum.active > 0
    const tokenPace = isWorking ? perMinute(readings, 'tokens', now) : undefined
    const usdPace = isWorking ? perMinute(readings, 'usd', now) : undefined
    const models = byModel(list)
    const burnNote =
      models.length > 1
        ? models
            .map(one => `${modelName(one.model)} ${Math.round((one.tokens / sum.tokens) * 100)}%`)
            .join(' · ')
        : t.burnWindow
    const money = [
      usd !== undefined && t.session(dollars(t, usd)),
      usdPace !== undefined && t.perHour(dollars(t, usdPace * 60)),
    ].filter(Boolean)
    const limitLines = limits.map(({ kind, percentUsed, resetsAt }, i) => {
      const resetsIn = resetsAt === undefined ? undefined : Date.parse(resetsAt) - now
      return t.limit(
          t.shortLimits[kind] ?? kind,
          Math.round(percentUsed),
          resetsIn !== undefined && resetsIn > 0 ? span(resetsIn) : undefined,
          i === 0,
        )
    })
    return (
      <Box flexDirection="column">
        <Box justifyContent="space-between" gap={2}>
          <Text bold>{t.costs}</Text>
          <Box flexShrink={0}>{closeButton}</Box>
        </Box>
        {money.length > 0 && <Text wrap="wrap">{money.join(' · ')}</Text>}
        {limitLines.length === 0 && (
          <Text dimColor wrap="wrap">
            {t.noLimits}
          </Text>
        )}
        {limitLines.map(line => (
          <Text wrap="truncate-end">{line}</Text>
        ))}
        {(isWorking ? limitWarnings(t, limits, readings, now) : []).map(text => (
          <Text color="warning" wrap="wrap">
            {text}
          </Text>
        ))}
        <Box gap={1}>
          <Box flexShrink={0}>
            <Text>{t.burn}</Text>
          </Box>
          <Box mono flexShrink={0}>
            <Text color={BLUE}>{chart(readings, now, isTerminal && e.props.bodyColumns < 70 ? 15 : 30, 1)[0]}</Text>
          </Box>
          <Text dimColor wrap="truncate-end">
            {burnNote}
            {tokenPace !== undefined && ` · ${t.perMinute(tokens(t, Math.round(tokenPace)))}`}
          </Text>
        </Box>
      </Box>
    )
  })
}
