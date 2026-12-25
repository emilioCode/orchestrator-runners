import { expect, test } from 'claude-code/testing'

import { filled, readProgress } from '../hooks/progress'
import type { Runner } from '../types'

const runner = (change: Partial<Runner>): Runner => ({
  id: 1, batch: 1, title: 'Docs', status: 'running', startedAt: 0, ...change,
})

test('reads a report, and refuses numbers that make no sense', () => {
  expect(readProgress({ done: 2, total: 5 })).toEqual({ done: 2, total: 5 })
  expect(readProgress({ done: 7, total: 5 })).toEqual({ done: 5, total: 5 })
  for (const input of [{}, { done: -1, total: 5 }, { done: 0, total: 0 }, { done: 1.5, total: 5 }, { done: '1', total: 5 }]) {
    expect(readProgress(input)).toBe(undefined)
  }
})

test('the bar is full only once the runner is done', () => {
  expect(filled(runner({}), 8)).toBe(0)
  expect(filled(runner({ progress: { done: 2, total: 4 } }), 8)).toBe(4)
  expect(filled(runner({ progress: { done: 4, total: 4 } }), 8)).toBe(7)
  expect(filled(runner({ status: 'done' }), 8)).toBe(8)
  expect(filled(runner({ status: 'failed', progress: { done: 1, total: 4 } }), 8)).toBe(2)
})
