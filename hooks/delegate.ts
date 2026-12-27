import type { Runner } from '../types'
import { isActive } from './format'
import { PLAIN_COMMANDS } from './split'

export const DELEGATE_SECTION = [
  '# Delegating work to subagents',
  'The person watches subagents in a live panel and wants the work done by them.',
  'Hand every task that reads, searches, changes or runs something to one or more subagents with the Agent tool, instead of doing it yourself. Split it only when the parts are independent and edit different files, and launch those parts together.',
  'A subagent knows nothing of this conversation: put in its prompt all it needs, including what was said and decided before.',
  `Tell each subagent this too: ${PLAIN_COMMANDS}`,
  'Subagents work in the current folder, not in a worktree. The one exception: the person asks for separate branches or PRs in parallel, or for isolation. Then start each of those subagents with the Agent tool\'s `isolation: "worktree"`, which gives it a new worktree of its own under .claude/worktrees/, on a branch of its own. Do not make those worktrees by hand. Such a worktree starts from a commit, without the uncommitted changes of the current folder: tell each subagent to stay in it, and to name its branch, commit and open its PR only as the person asked.',
  'When they end, check and report their results yourself.',
  'Answer directly, with no subagent, what you can answer from the conversation alone: a greeting, a question about what was just done, a short explanation.',
  'If you are a subagent yourself, ignore this section and do the work.',
].join('\n')

export type Spawned = {
  agentId: string
  title: string
  model?: string
  startedAt: number
  cwd: string
  base?: string
  isIsolated?: true
}

/**
 * Adds a subagent the engine started to the list. It joins the launch still at
 * work, else begins one of its own; a resumed one goes back to work.
 */
export const track = (list: readonly Runner[], spawned: Spawned): Runner[] => {
  if (list.some(one => one.agentId === spawned.agentId)) {
    return list.map(one =>
      one.agentId === spawned.agentId
        ? { ...one, status: 'running', endedAt: undefined }
        : one,
    )
  }
  const id = Math.max(0, ...list.map(one => one.id)) + 1
  const batch = list.findLast(isActive)?.batch ?? id
  return [...list, { ...spawned, id, batch, status: 'running' }]
}
