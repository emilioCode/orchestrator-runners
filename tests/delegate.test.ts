import { expect, test } from 'claude-code/testing'

import { track } from '../hooks/delegate'

const spawned = (agentId: string) => ({ agentId, title: agentId, startedAt: 1, cwd: '/repo' })

test('subagents started together share a launch', async () => {
  const list = track(track([], spawned('a')), spawned('b'))
  expect(list.map(one => [one.id, one.batch, one.status])).toEqual([
    [1, 1, 'running'],
    [2, 1, 'running'],
  ])
})

test('one started after the others ended begins a new launch', async () => {
  const ended = track([], spawned('a')).map(one => ({ ...one, status: 'done' as const }))
  expect(track(ended, spawned('b')).at(-1)!.batch).toBe(2)
})

test('a resumed subagent goes back to work instead of being listed twice', async () => {
  const ended = track([], spawned('a')).map(one => ({ ...one, status: 'done' as const, endedAt: 5 }))
  const list = track(ended, spawned('a'))
  expect(list).toHaveLength(1)
  expect(list[0]!.status).toBe('running')
  expect(list[0]!.endedAt).toBe(undefined)
})
