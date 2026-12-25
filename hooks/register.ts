import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Runner } from '../types'
import { statusText } from './format'
import { parse } from './parse'
import { SPLIT_SCHEMA, readParts, runnerPrompt, splitPrompt } from './split'
import type { Part } from './split'

const HELP = [
  '/runners <N> <task>   split the task and launch N runners',
  '/runners status       show every runner',
  '/runners stop [id]    stop one runner, or all of them',
].join('\n')

// Change the tag when a Runner's fields change: it declines older stored values.
const runners = atom({ plugin: 'orchestrator-runners', key: 'runners' } as const, [], {
  shape: 'runners-1',
})

const isActive = (runner: Runner) =>
  runner.status === 'starting' || runner.status === 'running'

const patch = ($: EngineInterface, id: number, change: Partial<Runner>) =>
  update($, runners, list =>
    list.map(one => (one.id === id ? { ...one, ...change } : one)),
  )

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

const launch = async ($: EngineInterface, count: number, task: string, max: number) => {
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
      title: part.title,
      status: 'starting' as const,
      startedAt,
    }))
    return [...list, ...fresh]
  })
  // One at a time: git locks the repository while it adds a worktree.
  for (const [i, runner] of fresh.entries()) {
    const part = parts[i]!
    await start($, runner, runnerPrompt(task, part, parts.filter(one => one !== part)), cwd)
  }

  const ids = new Set(fresh.map(one => one.id))
  const now = (await read($, runners)).filter(one => ids.has(one.id))
  const lines = [statusText(now, await $.agent.list(), await $.clock.now())]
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
        return {
          text: statusText(await read($, runners), await $.agent.list(), await $.clock.now()),
        }
      case 'stop':
        return { text: await stop($, command.id) }
      case 'launch':
        return { text: await launch($, command.count, command.task, max) }
    }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (!e.agentId) return result
    const runner = (await read($, runners)).find(one => one.agentId === e.agentId)
    if (!runner || runner.status === 'stopped') return result
    await patch($, runner.id, {
      status: e.reason === 'answer' ? 'done' : e.reason === 'aborted' ? 'stopped' : 'failed',
      note: e.answer || undefined,
      endedAt: await $.clock.now(),
    })
    await tidy($, runner.id)
    return result
  })
}
