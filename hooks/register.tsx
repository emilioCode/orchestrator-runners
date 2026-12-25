import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Language, Runner, Spending } from '../types'
import { addSample, byModel, chart, meter, perMinute, timeLeft } from './burn'
import { dollars, facts, isActive, modelName, span, statusText, tokens, totals, totalsText } from './format'
import { parse } from './parse'
import { SPLIT_SCHEMA, readParts, runnerPrompt, splitPrompt } from './split'
import type { Part } from './split'
import { textFor } from './text'


// Change the tag when a Runner's fields change: it declines older stored values.
const runners = atom({ plugin: 'orchestrator-runners', key: 'runners' } as const, [], {
  shape: 'runners-2',
})
const samples = atom({ plugin: 'orchestrator-runners', key: 'samples' } as const, [], {
  shape: 'samples-1',
})
const noSpending: Spending = { limits: [] }
const spending = atom({ plugin: 'orchestrator-runners', key: 'spending' } as const, noSpending, {
  shape: 'spending-1',
})
const shownAt = atom({ plugin: 'orchestrator-runners', key: 'now' } as const, 0)
const hiddenBatch = atom({ plugin: 'orchestrator-runners', key: 'hiddenBatch' } as const, 0)

const language = atom({ plugin: 'orchestrator-runners', key: 'language' } as const, 'en')

// The texts of the chosen language. Read while drawing, it draws again on a change.
const texts = async ($: EngineInterface) => textFor(await read($, language))

const speak = async ($: EngineInterface, chosen: Language) => {
  await update($, language, () => chosen)
  await $.store.set('language', chosen)
}

const COLOR = {
  starting: 'inactive',
  running: 'claude',
  done: 'success',
  failed: 'error',
  stopped: 'inactive',
} as const

const PANE = 'orchestrator-runners'
const openPanel = async ($: EngineInterface) => {
  await refresh($)
  return $.ui.open({ id: PANE, title: 'Runners' })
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
        tokens: Math.max(agent.tokenCount, one.tokens ?? 0),
        usd: agent.cost?.usd ?? one.usd,
      }
    }),
  )
  const { cost, rateLimits } = await $.session.usage()
  await update($, spending, () => ({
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
  const t = await texts($)
  if (count === 1) return [{ title: task.slice(0, 40), prompt: task }]
  const files = await $.process.run(['git', 'ls-files'], { cwd })
  const reply = await $.model.complete({
    model: 'sonnet',
    prompt: splitPrompt(count, task, files.stdout.split('\n').filter(Boolean)),
    schema: SPLIT_SCHEMA,
    maxTokens: 8000,
  })
  if (!reply.isAnswered) return t.splitFailed(reply.reason)
  return readParts(reply.text, count) ?? t.splitUnusable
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

    const agent = await $.agent.spawn({ prompt, description: runner.title, cwd: path })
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
  isDocked: boolean,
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
      const kept = (await read($, runners)).find(one => one.id === runner.id)?.worktree
      return t.stopped(runner.id, kept?.path)
    }),
  )
  return lines.join('\n')
}

export const register: Register = (on, options) => {
  const max = Number(options.maxRunners ?? 10)

  on('session.start', async ($, e, next) => {
    const stored = await $.store.get('language')
    if (stored === 'en' || stored === 'es') await update($, language, () => stored)
    const t = await texts($)
    await $.command.register({
      name: 'runners',
      description: t.description,
    })
    // A reload drops the timer while the runners go on.
    if ((await read($, runners)).some(isActive)) watch($)
    return next(e)
  })

  on('command.run', { command: 'runners' }, async ($, e) => {
    const command = parse(e.args)
    const t = await texts($)
    switch (command.kind) {
      case 'help':
        return { text: t.help }
      case 'error':
        return { text: `${t.usage[command.error]}\n\n${t.help}` }
      case 'status':
        await refresh($)
        return { text: statusText(t, await read($, runners), await $.clock.now()) }
      case 'panel': {
        const { isPlaced } = await openPanel($)
        return { text: isPlaced ? t.panelOpened : t.panelMissing }
      }
      case 'language':
        await speak($, command.language)
        return { text: (await texts($)).language }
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
    const t = await texts($)
    // Earlier launches have had their say, unless one of their runners still works.
    const sum = totals(list.filter(one => one.batch === batch || isActive(one)), await read($, shownAt))
    return (
      <Box gap={2}>
        <Text bold>
          {t.counts(sum.active, sum.ended)}
        </Text>
        <Text>{totalsText(t, sum)}</Text>
        <Button key="panel" label="Panel" onPress={() => openPanel($)} />
        {sum.active === 0 && (
          <Button key="hide" label={t.hide} onPress={() => update($, hiddenBatch, () => batch)} />
        )}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const chosen = await read($, language)
    const t = textFor(chosen)
    const languageSwitch = (
      <Button key="language" onPress={() => speak($, chosen === 'en' ? 'es' : 'en')}>
        <Text bold={chosen === 'en'} dimColor={chosen !== 'en'}>EN</Text>
        {' | '}
        <Text bold={chosen === 'es'} dimColor={chosen !== 'es'}>ES</Text>
      </Button>
    )
    const list = await read($, runners)
    const now = await read($, shownAt)
    if (list.length === 0) {
      return (
        <Box flexDirection="column" rowGap={1}>
          <Text dimColor>{t.none}</Text>
          <Box>{languageSwitch}</Box>
        </Box>
      )
    }

    const sum = totals(list, now)
    const most = Math.max(1, ...list.map(one => one.tokens ?? 0))
    const readings = await read($, samples)
    const { usd, limits } = await read($, spending)
    const isWorking = sum.active > 0
    const tokenPace = isWorking ? perMinute(readings, 'tokens', now) : undefined
    const usdPace = isWorking ? perMinute(readings, 'usd', now) : undefined
    const columns = Math.max(10, Math.min(60, e.props.bodyColumns))
    const money = [
      usd !== undefined && t.session(dollars(t, usd)),
      usdPace !== undefined && t.perHour(dollars(t, usdPace * 60)),
    ].filter(Boolean)
    const limitLines = limits.map(({ kind, percentUsed, resetsAt }) => {
      const resetsIn = resetsAt === undefined ? undefined : Date.parse(resetsAt) - now
      const left = isWorking ? timeLeft(readings, kind) : undefined
      return {
        text: t.limit(
          t.shortLimits[kind] ?? kind,
          Math.round(percentUsed),
          resetsIn !== undefined && resetsIn > 0 ? span(resetsIn) : undefined,
        ),
        warning:
          left !== undefined && (resetsIn === undefined || left < resetsIn)
            ? t.runsOut(t.limits[kind] ?? kind, span(left))
            : undefined,
      }
    })
    // The latest launch first, and its runners in order.
    const ordered = [...list].sort((a, b) => b.batch - a.batch || a.id - b.id)

    return (
      <Box flexDirection="column" rowGap={1}>
        <Box flexDirection="column">
          <Box justifyContent="space-between" gap={2}>
            <Text bold>{t.counts(sum.active, sum.ended)}</Text>
            <Box gap={1} flexShrink={0}>
              {sum.active > 0 && <Button key="stop-all" label={t.stopAll} onPress={() => stop($)} />}
              {languageSwitch}
            </Box>
          </Box>
          <Text wrap="wrap">
            {totalsText(t, sum)}
            {tokenPace !== undefined && ` · ${t.perMinute(tokens(t, Math.round(tokenPace)))}`}
          </Text>
          {money.length > 0 && <Text wrap="wrap">{money.join(' · ')}</Text>}
          <Text dimColor wrap="wrap">
            {limits.length === 0 ? t.noLimits : limitLines.map(one => one.text).join(' · ')}
          </Text>
          {limitLines.map(
            one =>
              one.warning !== undefined && (
                <Text color="warning" wrap="wrap">
                  {one.warning}
                </Text>
              ),
          )}
        </Box>
        <Box flexDirection="column" rowGap={e.surface === 'terminal' ? 0 : 1}>
          {ordered.map(runner => (
            <Box flexDirection="column">
              <Box justifyContent="space-between" gap={2}>
                <Text bold wrap="truncate-end">
                  {runner.id} {runner.title}
                </Text>
                <Box gap={1} flexShrink={0}>
                  <Text color={COLOR[runner.status]}>{t.status[runner.status]}</Text>
                  {runner.status === 'running' && (
                    <Button key={`stop-${runner.id}`} label={t.stop} onPress={() => stop($, runner.id)} />
                  )}
                </Box>
              </Box>
              <Box gap={1}>
                <Box mono flexShrink={0}>
                  <Text color="claude">{meter((runner.tokens ?? 0) / most, 10)}</Text>
                </Box>
                <Text dimColor wrap="truncate-end">
                  {facts(t, runner, now)}
                </Text>
              </Box>
              {runner.status === 'failed' && runner.note !== undefined && (
                <Text color="error" wrap="wrap">
                  {runner.note.split('\n')[0]}
                </Text>
              )}
            </Box>
          ))}
        </Box>
        <Box flexDirection="column">
          <Text bold>{t.burn}</Text>
          <Box flexDirection="column" mono width={columns}>
            {chart(readings, now, columns, 3).map(line => (
              <Text color="claude" wrap="clip">
                {line}
              </Text>
            ))}
            <Box justifyContent="space-between">
              <Text dimColor>{t.chartEnds[0]}</Text>
              <Text dimColor>{t.chartEnds[1]}</Text>
            </Box>
          </Box>
          {byModel(list).map(one => (
            <Box gap={1}>
              <Box mono flexShrink={0}>
                <Text color="claude">{meter(one.tokens / sum.tokens, 10)}</Text>
              </Box>
              <Text wrap="truncate-end">
                {modelName(one.model)} · {tokens(t, one.tokens)} · {Math.round((one.tokens / sum.tokens) * 100)}%
              </Text>
            </Box>
          ))}
          {usd !== undefined && (
            <Text dimColor>{t.costParts(dollars(t, sum.usd), dollars(t, Math.max(0, usd - sum.usd)))}</Text>
          )}
        </Box>
      </Box>
    )
  })
}
