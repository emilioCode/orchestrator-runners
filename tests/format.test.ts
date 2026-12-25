import { expect, test } from 'claude-code/testing'
import { modelFamily, shortEffort } from '../hooks/format'

test('names a model by its family', () => {
  expect(modelFamily('claude-haiku-5-5')).toBe('haiku')
  expect(modelFamily('claude-opus-5-6-20261101')).toBe('opus')
  expect(modelFamily('claude-3-5-sonnet-20241022')).toBe('sonnet')
  expect(modelFamily('us.anthropic.claude-opus-5-6-v1:0')).toBe('opus')
  expect(modelFamily('opus[1m]')).toBe('opus')
})

test('keeps every effort level within five columns', () => {
  expect(['low', 'medium', 'high', 'xhigh', 'max', 32000].map(shortEffort)).toEqual(['low', 'med', 'high', 'xhigh', 'max', '32000'])
})
