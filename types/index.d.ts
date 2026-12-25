export type RunnerStatus = 'starting' | 'running' | 'done' | 'failed' | 'stopped'

export type Runner = {
  id: number
  title: string
  status: RunnerStatus
  /** Absent until the subagent has started. */
  agentId?: string
  model?: string
  startedAt: number
  endedAt?: number
  /** The runner's own git worktree; absent once it was removed. */
  worktree?: { name: string; path: string; vcs: string; branch?: string }
  /** The runner's final answer, or why it failed. */
  note?: string
}

declare module 'claude-code' {
  interface PluginState {
    'orchestrator-runners': { runners: Shaped<Runner[]> }
  }
}
