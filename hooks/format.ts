import type { Report, Verdict } from './clean'
import type { Runner } from '../types'
import type { Text } from './text'

export const isActive = (runner: Runner): boolean =>
  runner.status === 'starting' || runner.status === 'running'

export const elapsed = (ms: number): string => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export const tokens = (t: Text, count: number): string =>
  count < 1000 ? String(count) : `${(count / 1000).toFixed(1).replace('.', t.decimal)}k`

export const dollars = (t: Text, usd: number): string =>
  (usd > 0 && usd < 0.01 ? '<$0.01' : `~$${usd.toFixed(2)}`).replace('.', t.decimal)

/** `claude-opus-5-6-20261101` reads as `opus-5-6`. */
export const modelName = (model: string): string =>
  model.replace(/^claude-/, '').replace(/-\d{8}$/, '')

// The family, with its version before it (`3-5-haiku`) or after (`sonnet-5-6`); a date is no version.
const MODEL = /(?:(\d{1,2})(?:-(\d{1,2}))?-)?([a-z]{3,})(?:-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?)?/i

/** `us.anthropic.claude-sonnet-5-6-v1:0` reads as `sonnet 5.6`: name and version, for a row. */
export const modelShort = (model: string): string => {
  const name = model.replace(/^.*claude-/, '')
  const found = name.match(MODEL)
  if (!found) return name
  const [, oldMajor, oldMinor, family, major = oldMajor, minor = oldMinor] = found
  return [family, major && [major, minor].filter(Boolean).join('.')].filter(Boolean).join(' ')
}

/** An effort level in five columns or fewer. */
export const shortEffort = (effort: string | number): string =>
  effort === 'medium' ? 'med' : String(effort).slice(0, 5)

/** Model, effort, tokens, time and cost of one runner; what is not known yet is left out. */
export const facts = (t: Text, runner: Runner, now: number): string =>
  [
    runner.model && modelName(runner.model),
    runner.effort !== undefined && t.effort(runner.effort),
    runner.tokens !== undefined && `${tokens(t, runner.tokens)} tokens`,
    elapsed((runner.endedAt ?? now) - runner.startedAt),
    runner.usd !== undefined && dollars(t, runner.usd),
  ]
    .filter(Boolean)
    .join(' · ')

export type Totals = { active: number; ended: number; failed: number; tokens: number; usd: number; ms: number }

export const totals = (runners: readonly Runner[], now: number): Totals => ({
  active: runners.filter(isActive).length,
  ended: runners.filter(one => !isActive(one) && one.status !== 'failed').length,
  failed: runners.filter(one => one.status === 'failed').length,
  tokens: runners.reduce((sum, one) => sum + (one.tokens ?? 0), 0),
  usd: runners.reduce((sum, one) => sum + (one.usd ?? 0), 0),
  ms:
    runners.length === 0
      ? 0
      : Math.max(...runners.map(one => one.endedAt ?? now)) -
        Math.min(...runners.map(one => one.startedAt)),
})

/** The latest launch, and earlier runners that still work. */
export const current = (runners: readonly Runner[]): Runner[] => {
  const batch = runners.at(-1)?.batch
  return runners.filter(one => one.batch === batch || isActive(one))
}

/** What needs a look first: the latest launch's failures, those at work, then the last to end. */
export const inOrder = (runners: readonly Runner[]): Runner[] => {
  const batch = runners.at(-1)?.batch
  const rank = (one: Runner) =>
    one.status === 'failed' && one.batch === batch ? 0 : isActive(one) ? 1 : 2
  return [...runners].sort(
    (a, b) =>
      rank(a) - rank(b) || (rank(a) === 2 ? (b.endedAt ?? 0) - (a.endedAt ?? 0) : 0) || a.id - b.id,
  )
}

export type Page<Item> = { items: Item[]; page: number; pages: number }

/** One page of a list; a page past the end is the last one. */
export const pageOf = <Item>(list: readonly Item[], page: number, size: number): Page<Item> => {
  const pages = Math.max(1, Math.ceil(list.length / size))
  const shown = Math.min(Math.max(0, page), pages - 1)
  return { items: list.slice(shown * size, (shown + 1) * size), page: shown, pages }
}

/** Cuts a text to its columns, the last one an ellipsis. */
export const cut = (text: string, columns: number): string =>
  text.length <= columns ? text : `${text.slice(0, Math.max(0, columns - 1)).trimEnd()}…`

export const totalsText = (t: Text, sum: Totals): string =>
  `${tokens(t, sum.tokens)} tokens · ${elapsed(sum.ms)} · ${dollars(t, sum.usd)}`

export const statusText = (t: Text, runners: readonly Runner[], now: number): string => {
  if (runners.length === 0) return t.none
  return runners
    .map(runner => {
      const lines = [
        `${runner.id}. ${runner.title}`,
        `   ${t.status[runner.status]} · ${facts(t, runner, now)}`,
      ]
      const folder = runner.worktree?.path ?? (runner.isIsolated ? runner.cwd : undefined)
      if (folder !== undefined) lines.push(`   ${folder}`)
      if (runner.note) lines.push(`   ${runner.note.split('\n')[0]}`)
      return lines.join('\n')
    })
    .join('\n')
}

const FEW = 3

const named = (t: Text, files: readonly string[]) =>
  `${files.slice(0, FEW).join(', ')}${files.length > FEW ? t.clean.more(files.length - FEW) : ''}`

/** What `/runners clean` removed and kept, and why. */
export const cleanText = (t: Text, report: Report): string => {
  if ('failed' in report) return t.clean.failed(report.failed)
  const { verdicts, main = 'main' } = report
  if (verdicts.length === 0) return t.clean.none
  const why = ({ reason }: Verdict): string => {
    switch (reason.kind) {
      case 'removed':
        return t.clean.merged(main)
      case 'changes':
      case 'ignored':
        return t.clean[reason.kind](named(t, reason.files))
      case 'ahead':
        return t.clean.ahead(reason.count, main)
      case 'error':
        return t.clean.error(reason.detail)
      case 'main':
        return t.clean.isMain
      default:
        return t.clean[reason.kind]
    }
  }
  const removed = verdicts.filter(one => one.reason.kind === 'removed').length
  const lines = verdicts.map(one => {
    const isRemoved = one.reason.kind === 'removed'
    const notes = [why(one)]
    if (isRemoved) {
      notes.push(
        one.branchKept === undefined
          ? t.clean.branchDeleted
          : t.clean.branchKept(one.branch ?? '', one.branchKept),
      )
      if (one.dropped?.length) notes.push(t.clean.dropped(named(t, one.dropped)))
    }
    return `${isRemoved ? `✓ ${t.clean.removed}` : `• ${t.clean.kept}`}: ${one.name} [${one.branch ?? t.clean.noBranch}]\n   ${notes.join('; ')}`
  })
  return [t.clean.summary(removed, verdicts.length - removed), ...lines].join('\n')
}

/** `2 h 10 min`, `3 d 4 h`: the two largest units, never less than a minute. */
export const span = (ms: number): string => {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ${minutes % 60} min`
  return `${Math.floor(hours / 24)} d ${hours % 24} h`
}
