import { expect, test } from 'claude-code/testing'
import { modelShort, shortEffort } from '../hooks/format'

test('names a model by its family', () => {
  const cases = {
    'claude-sonnet-5-6': 'sonnet 5.6',
    'claude-opus-5-6': 'opus 5.6',
    'claude-opus-5-6-20261101': 'opus 5.6',
    'claude-3-5-haiku-20241022': 'haiku 3.5',
    'claude-3-opus-20240229': 'opus 3',
    'claude-sonnet-5': 'sonnet 5',
    'claude-sonnet-4-20250514': 'sonnet 4',
    'us.anthropic.claude-opus-5-6-v1:0': 'opus 5.6',
    'claude-haiku-5-5@20261001': 'haiku 5.5',
    'claude-opus-5-6[1m]': 'opus 5.6',
    sonnet: 'sonnet',
    'opus[1m]': 'opus',
  }
  for (const [model, name] of Object.entries(cases)) expect(modelShort(model)).toBe(name)
})

test('keeps every effort level within five columns', () => {
  expect(['low', 'medium', 'high', 'xhigh', 'max', 32000].map(shortEffort)).toEqual(['low', 'med', 'high', 'xhigh', 'max', '32000'])
})
