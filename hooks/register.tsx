import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Runner } from '../types'
import { LABEL, facts, isActive, statusText, totals, totalsText } from './format'
import { parse } from './parse'
import { SPLIT_SCHEMA, readParts, runnerPrompt, splitPrompt } from './split'
import type { Part } from './split'

const HELP = [
  '/runners <N> <task>   split the task and launch N runners',
  '/runners status       show every runner',
  '/runners panel        open the live panel',
  '/runners stop [id]    stop one runner, or all of them',
].join('\n')

// Change the tag when a Runner's fields change: it declines older stored values.
const runners = atom({ plugin: 'orchestrator-runners', key: 'runners' } as const, [], {
  shape: 'runners-2',
})
const shownAt = atom({ plugin: 'orchestrator-runners', key: 'now' } as const, 0)
const hiddenBatch = atom({ plugin: 'orchestrator-runners', key: 'hiddenBatch' } as const, 0)

const COLOR = {
  starting: 'inactive',
  running: 'claude',
  done: 'success',
  failed: 'error',
  stopped: 'inactive',
} as const

const PANE = 'orchestrator-runners'
const openPanel = ($: EngineInterface) => $.ui.open({ id: PANE, title: 'Runners' })

const patch = ($: EngineInterface, id: number, change: Partial<Runner>) =>
  update($, runners, list =>
    list.map(one => (one.id === id ? { ...one, ...change } : one)),
  )

/** Copies each agent's model, tokens and cost onto its runner, and moves the shown time on. */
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
        tokens: Math.max(agent.tokenCount, one.tokens ?? 0),
        usd: agent.cost?.usd ?? one.usd,
      }
    }),
  )
  await update($, shownAt, () => now)
}

let ticking: { cancel: () => void } | undefined

/** Refreshes every second for as long as a runner works. */
const watch = ($: EngineInterface) => {
  ticking ??= $.clock.every(1000, () => {
    void (async () => {
      await refresh($)
      if (!(await read($, runners)).some(isActive)) {
        ticking?.cancel()
        ticking = undefined
      }
    })().catch(() => {})
  })
}

/** Removes the runner's worktree when it holds no work; one with changes stays. */
const tidy = async ($: EngineInterface, id: number) => {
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
  if (count === 1) return [{ title: task.slice(0, 40), prompt: task }]
  const files = await $.process.run(['git', 'ls-files'], { cwd })
  const reply = await $.model.complete({
    model: 'sonnet',
    prompt: splitPrompt(count, task, files.stdout.split('\n').filter(Boolean)),
    schema: SPLIT_SCHEMA,
    maxTokens: 8000,
  })
  if (!reply.isAnswered) return `Could not split the task (${reply.reason}).`
  return readParts(reply.text, count) ?? 'Could not split the task: the reply was not usable.'
}

const start = async (
  $: EngineInterface,
  runner: Runner,
  prompt: string,
  cwd: string,
) => {
  const fail = (note: string) =>
    $.clock.now().then(endedAt => patch($, runner.id, { status: 'failed', note, endedAt }))
  try {
    const name = `runners/${runner.startedAt.toString(36)}-${runner.id}`
    const copy = await $.vcs.isolate({ name, from: cwd, for: 'agent', base: 'head' })
    if (copy.deny !== undefined) return await fail(copy.deny)
    const { path, vcs, branch } = copy
    await patch($, runner.id, { worktree: { name, path, vcs, branch } })

    const agent = await $.agent.spawn({ prompt, description: runner.title, cwd: path })
    if (agent.deny !== undefined || !agent.agentId) {
      await fail(agent.deny ?? 'The subagent did not start.')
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
  isDocked: boolean,
) => {
  const { concurrent, isBackgroundEnabled } = await $.agent.limits()
  if (!isBackgroundEnabled) return 'This session cannot run subagents in the background.'
  const limit = Math.min(max, concurrent)
  const active = (await read($, runners)).filter(isActive).length
  if (active + count > limit) {
    return `The limit is ${limit} runners at once and ${active} are active.`
  }

  const cwd = await $.session.cwd()
  // The runners' own worktrees are no change of the person's.
  const git = await $.process.run(
    ['git', 'status', '--porcelain', '--', ':/', ':(top,exclude).claude/worktrees'],
    { cwd },
  )
  if (git.exitCode !== 0) return 'Runners need a git repository: each one works in its own worktree.'

  const parts = await split($, count, task, cwd)
  if (typeof parts === 'string') return parts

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
    }))
    return [...list, ...fresh]
  })
  await update($, shownAt, () => startedAt)
  watch($)
  // On the main screen a pane would cover the conversation, so there the band stands alone.
  if (isDocked) void openPanel($)
  // One at a time: git locks the repository while it adds a worktree.
  for (const [i, runner] of fresh.entries()) {
    const part = parts[i]!
    await start($, runner, runnerPrompt(task, part, parts.filter(one => one !== part)), cwd)
  }

  const ids = new Set(fresh.map(one => one.id))
  const now = (await read($, runners)).filter(one => ids.has(one.id))
  const lines = [statusText(now, await $.clock.now())]
  if (parts.length < count) {
    lines.push(`The task divided into ${parts.length} parts, so ${parts.length} runners started.`)
  }
  if (git.stdout.trim() !== '') {
    lines.push('Your uncommitted changes are not in the runners\' copies: they start from the last commit.')
  }
  return lines.join('\n\n')
}

const stop = async ($: EngineInterface, id?: number) => {
  const list = await read($, runners)
  if (id !== undefined && !list.some(one => one.id === id)) return `There is no runner ${id}.`
  const targets = list.filter(one => one.status === 'running' && (id === undefined || one.id === id))
  if (targets.length === 0) return id === undefined ? 'No runner is running.' : `Runner ${id} is not running.`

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
        return `Runner ${runner.id} could not be stopped: ${answer.deny}`
      }
      await tidy($, runner.id)
      const kept = (await read($, runners)).find(one => one.id === runner.id)?.worktree
      return `Runner ${runner.id} stopped.${kept ? ` Its changes are in ${kept.path}` : ''}`
    }),
  )
  return lines.join('\n')
}

export const register: Register = (on, options) => {
  const max = Number(options.maxRunners ?? 10)

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'runners',
      description: 'Run N subagents in parallel, each in its own worktree',
    })
    // A reload drops the timer while the runners go on.
    if ((await read($, runners)).some(isActive)) watch($)
    return next(e)
  })

  on('command.run', { command: 'runners' }, async ($, e) => {
    const command = parse(e.args)
    switch (command.kind) {
      case 'help':
        return { text: HELP }
      case 'error':
        return { text: `${command.message}\n\n${HELP}` }
      case 'status':
        await refresh($)
        return { text: statusText(await read($, runners), await $.clock.now()) }
      case 'panel': {
        const { isPlaced } = await openPanel($)
        return { text: isPlaced ? 'Runners panel opened.' : 'This app cannot show the panel. Use /runners status.' }
      }
      case 'stop':
        return { text: await stop($, command.id) }
      case 'launch':
        return {
          text: await launch($, command.count, command.task, max, e.presentation.isFullscreen),
        }
    }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (!e.agentId) return result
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

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const list = await read($, runners)
    const batch = list.at(-1)?.batch
    if (batch === undefined || e.props.hasSurvey) return next(e)
    if ((await read($, hiddenBatch)) >= batch && !list.some(isActive)) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    // Earlier launches have had their say, unless one of their runners still works.
    const sum = totals(list.filter(one => one.batch === batch || isActive(one)), await read($, shownAt))
    return (
      <Box gap={2}>
        <Text bold>
          {sum.active} active · {sum.ended} ended
        </Text>
        <Text>{totalsText(sum)}</Text>
        <Button key="panel" label="Panel" onPress={() => openPanel($)} />
        {sum.active === 0 && (
          <Button key="hide" label="Hide" onPress={() => update($, hiddenBatch, () => batch)} />
        )}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Progress, Text } = $.ui.resolve(e)
    const list = await read($, runners)
    const now = await read($, shownAt)
    if (list.length === 0) return <Text dimColor>No runners yet. Try /runners 3 {'<task>'}</Text>

    const sum = totals(list, now)
    const most = Math.max(1, ...list.map(one => one.tokens ?? 0))
    return (
      <Box flexDirection="column" rowGap={1}>
        <Box flexDirection="column">
          <Box justifyContent="space-between" gap={2}>
            <Text bold>
              {sum.active} active · {sum.ended} ended
            </Text>
            {sum.active > 0 && <Button key="stop-all" label="Stop all" onPress={() => stop($)} />}
          </Box>
          <Text dimColor>{totalsText(sum)}</Text>
        </Box>
        {[...list].reverse().map(runner => (
          <Box flexDirection="column">
            <Box justifyContent="space-between" gap={2}>
              <Text bold wrap="truncate-end">
                {runner.id} {runner.title}
              </Text>
              <Box gap={1} flexShrink={0}>
                <Text color={COLOR[runner.status]}>{LABEL[runner.status]}</Text>
                {runner.status === 'running' && (
                  <Button key={`stop-${runner.id}`} label="Stop" onPress={() => stop($, runner.id)} />
                )}
              </Box>
            </Box>
            <Text wrap="truncate-end">{facts(runner, now)}</Text>
            <Progress label={`Tokens of runner ${runner.id}`} value={(runner.tokens ?? 0) / most} valueText="" />
            {runner.status === 'failed' && runner.note !== undefined && (
              <Text color="error" wrap="wrap">
                {runner.note.split('\n')[0]}
              </Text>
            )}
          </Box>
        ))}
      </Box>
    )
  })
}
