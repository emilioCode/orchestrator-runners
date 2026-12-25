import type { Runner } from '../types'

export const LABEL = {
  starting: '… starting',
  running: '● running',
  done: '✓ done',
  failed: '✗ failed',
  stopped: '■ stopped',
} as const

export const isActive = (runner: Runner): boolean =>
  runner.status === 'starting' || runner.status === 'running'

export const elapsed = (ms: number): string => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export const tokens = (count: number): string =>
  count < 1000 ? String(count) : `${(count / 1000).toFixed(1)}k`

export const dollars = (usd: number): string =>
  usd > 0 && usd < 0.01 ? '<$0.01' : `~$${usd.toFixed(2)}`

/** `claude-opus-5-6-20261101` reads as `opus-5-6`. */
export const modelName = (model: string): string =>
  model.replace(/^claude-/, '').replace(/-\d{8}$/, '')

/** Model, tokens, time and cost of one runner; what is not known yet is left out. */
export const facts = (runner: Runner, now: number): string =>
  [
    runner.model && modelName(runner.model),
    runner.tokens !== undefined && `${tokens(runner.tokens)} tokens`,
    elapsed((runner.endedAt ?? now) - runner.startedAt),
    runner.usd !== undefined && dollars(runner.usd),
  ]
    .filter(Boolean)
    .join(' · ')

export type Totals = { active: number; ended: number; tokens: number; usd: number; ms: number }

export const totals = (runners: readonly Runner[], now: number): Totals => ({
  active: runners.filter(isActive).length,
  ended: runners.filter(one => !isActive(one)).length,
  tokens: runners.reduce((sum, one) => sum + (one.tokens ?? 0), 0),
  usd: runners.reduce((sum, one) => sum + (one.usd ?? 0), 0),
  ms:
    runners.length === 0
      ? 0
      : Math.max(...runners.map(one => one.endedAt ?? now)) -
        Math.min(...runners.map(one => one.startedAt)),
})

export const totalsText = (sum: Totals): string =>
  `${tokens(sum.tokens)} tokens · ${elapsed(sum.ms)} · ${dollars(sum.usd)}`

export const statusText = (runners: readonly Runner[], now: number): string => {
  if (runners.length === 0) return 'No runners yet. Try /runners 3 <task>.'
  return runners
    .map(runner => {
      const lines = [
        `${runner.id}. ${runner.title}`,
        `   ${LABEL[runner.status]} · ${facts(runner, now)}`,
      ]
      if (runner.worktree) lines.push(`   ${runner.worktree.path}`)
      if (runner.note) lines.push(`   ${runner.note.split('\n')[0]}`)
      return lines.join('\n')
    })
    .join('\n')
}
