import { expect, test } from 'claude-code/testing'

import { branches } from '../hooks/branches'
import type { Runner, RunnerStatus } from '../types'

const runner = (id: number, status: RunnerStatus): Runner => ({
  id, batch: 1, status, title: '', startedAt: 0,
})

test('ties each runner, and the files of the unfolded ones, to the orchestrator', async () => {
  const lately = { action: 'read' as const, path: 'a.ts' }
  const files = {
    1: { reads: ['a.ts', 'b.ts'], changes: [{ path: 'b.ts', kind: 'edited' as const }], lately },
    2: { reads: ['a.ts'], changes: [], lately },
    3: { reads: ['a.ts'], changes: [], lately },
  }
  const list = [runner(1, 'running'), runner(2, 'running'), runner(3, 'done'), runner(4, 'done')]
  const show = (expanded: number[]) =>
    branches(list, files, expanded).map(one =>
      one.lines + (one.row === 'runner' ? one.runner.id : one.row === 'file' ? one.file.path : one.row),
    )
  expect(show([1, 4])).toEqual([
    '├ 1', '│ ├ b.ts', '│ └ a.ts', '├ 2', '│   lately', '├ 3', '└ 4', '  └ empty',
  ])
})
