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
  /** What its latest request carried; absent on a model that takes none. */
  effort?: string | number
  /** As last read from the engine, which forgets an agent some time after it ends. */
  tokens?: number
  usd?: number
  /** Steps of its own plan, as the runner reports them. */
  progress?: { done: number; total: number }
  /** Tokens spent between its latest readings, about five seconds apart. */
  pace?: number[]
  startedAt: number
  endedAt?: number
  /** The commit its copy started from. */
  base?: string
  /** The runner's own git worktree; absent once it was removed. */
  worktree?: { name: string; path: string; vcs: string; branch?: string }
  /** The folder a subagent Claude started works in, as the engine gives it. */
  cwd?: string
  /** That folder is a worktree the engine made for it alone; the mod never removes it. */
  isIsolated?: true
  /** The runner's final answer, or why it failed. */
  note?: string
}

/** A file changed since the runner's first commit; no line counts for a binary one. */
export type Change = {
  path: string
  kind: 'edited' | 'new' | 'deleted'
  added?: number
  removed?: number
}

/** The files a runner touched, their paths within its folder. */
export type Touched = { reads: string[]; changes: Change[]; lately?: Lately; writes?: string[] }

/** The file a runner last read or wrote. */
export type Lately = { action: 'read' | 'wrote'; path: string }

export type Layout = 'list' | 'tree'

/** A line of a file's changes, `at` its number; a gap stands for lines left out. */
export type DiffLine = { kind: 'added' | 'removed' | 'same' | 'gap'; at?: number; text: string }

/** The changes of the file the panel shows; no `lines` when they could not be read. */
export type Diff = { id: number; path: string; lines?: DiffLine[] }

/** What the panel shows: a page of the list, one runner's files, or one file's changes. */
export type View = { page: number; open?: number; filePage: number; file?: string; linePage: number; expanded: number[]; treePage: number }

/** What had been spent at a time: the runners' tokens and cost, and each limit's percentage. */
export type Sample = {
  at: number
  tokens: number
  usd: number
  limits: Record<string, number>
}

/** The session's figures as last read; the engine's estimate, not a bill. */
export type Spending = {
  /** The model of the main conversation, which launches the runners. */
  model?: string
  usd?: number
  limits: { kind: string; percentUsed: number; resetsAt?: string }[]
}

declare module 'claude-code' {
  interface PluginState {
    'orchestrator-runners': {
      runners: Shaped<Runner[]>
      /** By runner id. */
      files: Shaped<Record<string, Touched>>
      view: Shaped<View>
      diff: Shaped<Diff | null>
      /** Kept in the mod's store too, for the next sessions. */
      layout: Layout
      samples: Shaped<Sample[]>
      spending: Shaped<Spending>
      /** The time the drawings show, moved on by the clock while a runner works. */
      now: number
      /** Kept in the mod's store too, for the next sessions. */
      language: Language
      /** Whether Claude is told to hand its work to subagents. Kept in the store too. */
      auto: boolean
      /** Whether the moving mark failed to draw, so that a still one stands in. */
      isStill: boolean
      /** The name other sessions message this one by; empty while unknown. */
      sessionName: string
    }
  }
}
