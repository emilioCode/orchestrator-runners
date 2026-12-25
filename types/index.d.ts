export type Language = 'en' | 'es'

export type RunnerStatus = 'starting' | 'running' | 'done' | 'failed' | 'stopped'

export type Runner = {
  id: number
  /** The launch it belongs to: runners started by one command share it. */
  batch: number
  title: string
  status: RunnerStatus
  /** Absent until the subagent has started. */
  agentId?: string
  model?: string
  /** As last read from the engine, which forgets an agent some time after it ends. */
  tokens?: number
  usd?: number
  startedAt: number
  endedAt?: number
  /** The runner's own git worktree; absent once it was removed. */
  worktree?: { name: string; path: string; vcs: string; branch?: string }
  /** The runner's final answer, or why it failed. */
  note?: string
}

declare module 'claude-code' {
  interface PluginState {
    'orchestrator-runners': {
      runners: Shaped<Runner[]>
      /** The time the drawings show, moved on by the clock while a runner works. */
      now: number
      /** The last launch whose band the person hid. */
      hiddenBatch: number
      /** Kept in the mod's store too, for the next sessions. */
      language: Language
    }
  }
}
