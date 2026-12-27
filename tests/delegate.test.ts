import { expect, test } from 'claude-code/testing'

import { DELEGATE_SECTION, track } from '../hooks/delegate'
import { PLAIN_COMMANDS } from '../hooks/split'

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

test('has subagents told to run simple commands, one per call', async () => {
  expect(DELEGATE_SECTION).toContain(PLAIN_COMMANDS)
})

test('asks for worktrees only for separate branches or isolation, and by the engine', async () => {
  expect(DELEGATE_SECTION).toContain('Subagents work in the current folder, not in a worktree.')
  expect(DELEGATE_SECTION).toContain('separate branches or PRs in parallel, or for isolation')
  expect(DELEGATE_SECTION).toContain('isolation: "worktree"')
  expect(DELEGATE_SECTION).toContain('.claude/worktrees/')
})
