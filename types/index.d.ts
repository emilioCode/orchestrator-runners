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

/** What had been spent at a time: the runners' tokens and cost, and each limit's percentage. */
export type Sample = {
  at: number
  tokens: number
  usd: number
  limits: Record<string, number>
}

/** The session's figures as last read; the engine's estimate, not a bill. */
export type Spending = {
  usd?: number
  limits: { kind: string; percentUsed: number; resetsAt?: string }[]
}

declare module 'claude-code' {
  interface PluginState {
    'orchestrator-runners': {
      runners: Shaped<Runner[]>
      samples: Shaped<Sample[]>
      spending: Shaped<Spending>
      /** The time the drawings show, moved on by the clock while a runner works. */
      now: number
      /** The last launch whose band the person hid. */
      hiddenBatch: number
      /** Kept in the mod's store too, for the next sessions. */
      language: Language
    }
  }
}
