import { expect, test } from 'claude-code/testing'

import { readPatch, wrapLines } from '../hooks/diff'

test('numbers the lines of a patch, with a gap between its parts', async () => {
  const patch = [
    'diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts',
    '@@ -1,2 +1,3 @@', ' one', '-two', '+--- 2', '+\tthree\r',
    '@@ -10 +11 @@ fn()', '-ten\u001b[31m', '\\ No newline at end of file', '+TEN', '',
  ].join('\n')
  expect(readPatch(patch)).toEqual([
    { kind: 'same', at: 1, text: 'one' },
    { kind: 'removed', at: 2, text: 'two' },
    { kind: 'added', at: 2, text: '--- 2' },
    { kind: 'added', at: 3, text: '  three' },
    { kind: 'gap', text: '' },
    { kind: 'removed', at: 10, text: 'ten[31m' },
    { kind: 'added', at: 11, text: 'TEN' },
  ])
  expect(readPatch('Binary files a/x.png and b/x.png differ\n')).toEqual([])
})

test('breaks a long line into rows, numbered once', async () => {
  expect(wrapLines([{ kind: 'added', at: 7, text: 'abcdefg' }], 3)).toEqual([
    { kind: 'added', at: 7, text: 'abc' },
    { kind: 'added', at: undefined, text: 'def' },
    { kind: 'added', at: undefined, text: 'g' },
  ])
  expect(wrapLines([{ kind: 'same', at: 1, text: 'one two six' }], 9).map(one => one.text)).toEqual([
    'one two ',
    'six',
  ])
})
