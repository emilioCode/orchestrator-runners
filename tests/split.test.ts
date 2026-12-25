import { expect, test } from 'claude-code/testing'

import { readParts } from '../hooks/split'

const reply = (n: number) =>
  JSON.stringify({ parts: Array.from({ length: n }, () => ({ title: 'a', prompt: 'b' })) })

test('reads as many parts as runners, or fewer', async () => {
  expect(readParts(reply(3), 3)?.length).toBe(3)
  expect(readParts(reply(2), 3)?.length).toBe(2)
})

test('refuses a reply it cannot use whole', async () => {
  for (const text of ['', 'null', '{}', reply(0), reply(4), '{"parts":[{"title":"a"}]}']) {
    expect(readParts(text, 3)).toBe(undefined)
  }
})
