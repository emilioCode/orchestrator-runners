import type { Runner, Sample } from '../types'

export const WINDOW = 5 * 60_000
const EVERY = 5_000

/**
 * Adds a reading, holding one each five seconds over the last five minutes. The
 * newest is always kept: it takes the place of one that came too soon before it.
 */
export const addSample = (samples: readonly Sample[], next: Sample): Sample[] => {
  const kept = samples.filter(one => one.at < next.at && one.at >= next.at - WINDOW - EVERY)
  const last = kept.at(-1)
  const before = kept.at(-2)
  if (last && before && last.at - before.at < EVERY) kept.pop()
  return [...kept, next]
}

type Figure = 'tokens' | 'usd'

/** The figure at a time, on the straight line between the readings around it. */
const at = (samples: readonly Sample[], figure: Figure, time: number): number => {
  const after = samples.findIndex(one => one.at >= time)
  if (after === -1) return samples.at(-1)?.[figure] ?? 0
  const right = samples[after]!
  const left = samples[after - 1]
  if (!left) return right[figure]
  const share = (time - left.at) / (right.at - left.at)
  return left[figure] + (right[figure] - left[figure]) * share
}

/**
 * What was spent a minute over the last minute. Undefined before half a minute of
 * readings: every runner loads its context at once, which would read as its pace.
 */
export const perMinute = (
  samples: readonly Sample[],
  figure: Figure,
  now: number,
): number | undefined => {
  const from = Math.max(samples[0]?.at ?? now, now - 60_000)
  if (now - from < 30_000) return undefined
  return ((at(samples, figure, now) - at(samples, figure, from)) / (now - from)) * 60_000
}

const BLOCKS = ' ▁▂▃▄▅▆▇█'

/** Tokens over the last five minutes as lines of block characters, the top one first. */
export const chart = (
  samples: readonly Sample[],
  now: number,
  columns: number,
  rows: number,
): string[] => {
  const from = Math.max(samples[0]?.at ?? now, now - WINDOW)
  const step = (now - from) / columns
  const spent = Array.from({ length: columns }, (_, i) =>
    step <= 0
      ? 0
      : at(samples, 'tokens', from + step * (i + 1)) - at(samples, 'tokens', from + step * i),
  )
  const most = Math.max(...spent)
  return Array.from({ length: rows }, (_, row) =>
    spent
      .map(value => {
        const height = most > 0 ? Math.ceil((value / most) * rows * 8) : 0
        const level = Math.min(8, Math.max(0, height - (rows - 1 - row) * 8))
        return BLOCKS[level]
      })
      .join(''),
  )
}

/**
 * How long until a limit is used up at the pace of the readings, in
 * milliseconds; undefined with under a minute of them, or when it hardly rises.
 */
export const timeLeft = (samples: readonly Sample[], kind: string): number | undefined => {
  const read = samples.filter(one => one.limits[kind] !== undefined)
  const first = read[0]
  const last = read.at(-1)
  if (!first || !last || last.at - first.at < 60_000) return undefined
  const rise = last.limits[kind]! - first.limits[kind]!
  // Percentages often come whole, so one point may be mere rounding.
  if (rise < 2) return undefined
  return Math.max(0, ((100 - last.limits[kind]!) * (last.at - first.at)) / rise)
}

export const byModel = (runners: readonly Runner[]): { model: string; tokens: number }[] => {
  const sums = new Map<string, number>()
  for (const { model, tokens } of runners) {
    if (model !== undefined && tokens) sums.set(model, (sums.get(model) ?? 0) + tokens)
  }
  return [...sums]
    .map(([model, tokens]) => ({ model, tokens }))
    .sort((a, b) => b.tokens - a.tokens)
}

/**
 * What was spent between readings of an agent's total. The first reading holds
 * its whole context, which would dwarf the rest, so it is no pace.
 */
export const paceOf = (readings: readonly number[]): number[] =>
  readings.slice(1).flatMap((value, i) => (readings[i] === 0 ? [] : [Math.max(0, value - readings[i]!)]))

/** The latest values as one line of blocks, against the right edge. */
export const spark = (values: readonly number[], columns: number): string => {
  const shown = values.slice(-columns)
  const most = Math.max(1, ...shown)
  return shown
    .map(value => BLOCKS[Math.max(1, Math.ceil((value / most) * 8))])
    .join('')
    .padStart(columns)
}
