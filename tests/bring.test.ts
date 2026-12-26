import { expect, test } from 'claude-code/testing'

import { refusedFiles } from '../hooks/bring'

test('names each file git refused, once', () => {
  expect(
    refusedFiles(
      [
        'error: patch failed: src/a b.txt:1',
        'error: src/a b.txt: patch does not apply',
        'error: mine.txt: already exists in working directory',
        'error: gone.txt: No such file or directory',
      ].join('\n'),
    ),
  ).toEqual(['src/a b.txt', 'mine.txt', 'gone.txt'])
  expect(refusedFiles('fatal: not a git repository')).toEqual([])
})
