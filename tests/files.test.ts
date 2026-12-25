import { expect, test } from 'claude-code/testing'

import { conflicts, readDiff, readUntracked, tree, within } from '../hooks/files'
import { cut, inOrder, pageOf } from '../hooks/format'
import type { Runner, RunnerStatus } from '../types'

test('reads kinds and lines from git, whatever the name', async () => {
  const output =
    ':100644 100644 422c2b7 0000000 M\0a.txt\0:100644 000000 587be6b 0000000 D\0dél ete.txt\0' +
    ':000000 100644 0000000 e69de29 A\0s/logo.png\x002\t1\ta.txt\x000\t1\tdél ete.txt\0-\t-\ts/logo.png\0'
  expect(readDiff(output)).toEqual([
    { path: 'a.txt', kind: 'edited', added: 2, removed: 1 },
    { path: 'dél ete.txt', kind: 'deleted', added: 0, removed: 1 },
    { path: 's/logo.png', kind: 'new' },
  ])
  expect(readDiff('')).toEqual([])
  expect(readUntracked('s/[n] ew.txt\0b.png\0', 's/[n] ew.txt\x003\n')).toEqual([
    { path: 's/[n] ew.txt', kind: 'new', added: 3, removed: 0 },
    { path: 'b.png', kind: 'new' },
  ])
})

test('knows a path of the copy from one outside', async () => {
  expect(within('/copies/one', '/copies/one/src/a.ts')).toBe('src/a.ts')
  expect(within('/copies/one', '/copies/one-more/a.ts')).toBe(undefined)
  expect(within('C:\\copies\\one', 'C:\\copies\\one\\src\\a.ts')).toBe('src/a.ts')
})

test('groups files by folder, the changed before the read', async () => {
  const lines = tree({
    reads: ['src/a.ts', 'src/b.ts', 'README.md'],
    changes: [{ path: 'src/b.ts', kind: 'edited', added: 1, removed: 0 }],
  })
  expect(lines.map(one => ('folder' in one ? one.folder : `${one.name} ${one.kind}`))).toEqual([
    'README.md read',
    'src/',
    'b.ts edited',
    'a.ts read',
  ])
})

const runner = (id: number, batch: number, status: RunnerStatus, endedAt?: number): Runner => ({
  id, batch, status, endedAt, title: '', startedAt: 0,
})

test('two runners that only read a file are no conflict', async () => {
  const change = { path: 'a.ts', kind: 'edited' as const }
  const list = [runner(1, 1, 'running'), runner(2, 1, 'running'), runner(3, 1, 'running')]
  const files = {
    1: { reads: ['a.ts'], changes: [] },
    2: { reads: [], changes: [change] },
    3: { reads: [], changes: [change] },
  }
  expect(conflicts(list, files)).toEqual([{ path: 'a.ts', ids: [2, 3] }])
  expect(conflicts(list.slice(0, 2), files)).toEqual([])
})

test('puts new failures first, then the active, then the last to end', async () => {
  const list = [
    runner(1, 1, 'failed', 10),
    runner(2, 1, 'done', 30),
    runner(3, 1, 'running'),
    runner(4, 4, 'done', 20),
    runner(5, 4, 'running'),
    runner(6, 4, 'failed', 25),
  ]
  expect(inOrder(list).map(one => one.id)).toEqual([6, 3, 5, 2, 4, 1])
})

test('a page past the end is the last one', async () => {
  expect(pageOf([1, 2, 3, 4, 5, 6], 9, 5)).toEqual({ items: [6], page: 1, pages: 2 })
  expect(pageOf([], 0, 5)).toEqual({ items: [], page: 0, pages: 1 })
  expect(cut('Write the guide', 10)).toBe('Write the…')
})
