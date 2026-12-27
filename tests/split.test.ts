import { expect, test } from 'claude-code/testing'

import { PLAIN_COMMANDS, readParts, runnerPrompt } from '../hooks/split'

const reply = (deliverables: number, ...covers: number[][]) =>
  JSON.stringify({
    deliverables: Array.from({ length: deliverables }, (_, i) => `d${i}`),
    parts: covers.map(one => ({ title: 'a', prompt: 'b', covers: one })),
  })

test('reads parts that do the whole task, as many as runners or fewer', async () => {
  expect(readParts(reply(3, [0], [1], [2]), 3)?.length).toBe(3)
  expect(readParts(reply(3, [0, 2], [1]), 3)?.length).toBe(2)
})

test('tells a runner to run simple commands, one per call', async () => {
  expect(PLAIN_COMMANDS).toContain('one per call')
  expect(runnerPrompt('all', { title: 'a', prompt: 'b' }, [])).toContain(PLAIN_COMMANDS)
})

test('refuses parts that leave work out', async () => {
  expect(readParts(reply(3, [0]), 3)).toBe(undefined)
  expect(readParts(reply(3, [0], [1]), 3)).toBe(undefined)
})

test('refuses a reply it cannot use whole', async () => {
  for (const text of ['', 'null', '{}', reply(1), reply(0, [0]), reply(4, [0], [1], [2], [3])]) {
    expect(readParts(text, 3)).toBe(undefined)
  }
  expect(readParts('{"deliverables":["a"],"parts":[{"title":"a","covers":[0]}]}', 3)).toBe(undefined)
})
