import { expect, test } from 'claude-code/testing'

import { addSample, byModel, chart, paceOf, perMinute, spark, timeLeft } from '../hooks/burn'
import type { Sample } from '../types'

const sample = (seconds: number, tokens: number, limit?: number): Sample => ({
  at: seconds * 1000,
  tokens,
  usd: tokens / 1000,
  limits: limit === undefined ? {} : { five_hour: limit },
})
const collect = (list: Sample[]) => list.reduce<Sample[]>((all, one) => addSample(all, one), [])

test('keeps five minutes of readings, and always the newest', async () => {
  const kept = collect(Array.from({ length: 1200 }, (_, i) => sample(i, i * 10)))
  expect(kept.at(-1)?.at).toBe(1_199_000)
  expect(kept.length < 65).toBe(true)
  expect(kept[0]!.at >= 890_000).toBe(true)
})

test('reads the pace of the last minute, not of the whole run', async () => {
  const list = [sample(0, 0), sample(60, 60_000), sample(120, 66_000)]
  expect(perMinute(list, 'tokens', 120_000)).toBe(6000)
  expect(perMinute([sample(0, 0), sample(20, 90_000)], 'tokens', 20_000)).toBe(undefined)
})

test('draws the busiest stretch at full height', async () => {
  const lines = chart([sample(0, 0), sample(50, 100), sample(100, 1000)], 100_000, 10, 2)
  expect(lines.length).toBe(2)
  expect(lines[0]).toBe('     █████')
  expect(chart([], 0, 4, 1)).toEqual(['    '])
})

test('foresees a limit only when it rises, over a minute or more', async () => {
  expect(timeLeft([sample(0, 0, 50), sample(120, 0, 60)], 'five_hour')).toBe(480_000)
  expect(timeLeft([sample(0, 0, 50), sample(30, 0, 60)], 'five_hour')).toBe(undefined)
  expect(timeLeft([sample(0, 0, 50), sample(120, 0, 51)], 'five_hour')).toBe(undefined)
  expect(timeLeft([sample(0, 0, 90), sample(120, 0, 2)], 'five_hour')).toBe(undefined)
  expect(timeLeft([sample(0, 0), sample(120, 0)], 'five_hour')).toBe(undefined)
})

test('sums tokens by model, the largest first', async () => {
  const runner = { batch: 1, title: '', status: 'done' as const, startedAt: 0 }
  expect(
    byModel([
      { ...runner, id: 1, model: 'a', tokens: 5 },
      { ...runner, id: 2, model: 'b', tokens: 9 },
      { ...runner, id: 3, model: 'a', tokens: 1 },
      { ...runner, id: 4 },
    ]),
  ).toEqual([{ model: 'b', tokens: 9 }, { model: 'a', tokens: 6 }])
})

test('draws the recent pace, without the jump of the first context', async () => {
  expect(paceOf([0, 30_000, 30_100, 30_900, 30_900])).toEqual([100, 800, 0])
  expect(paceOf([])).toEqual([])
  expect(spark([100, 800, 0], 5)).toBe('  ▁█▁')
  expect(spark([9, 9, 1, 2], 2)).toBe('▄█')
})
