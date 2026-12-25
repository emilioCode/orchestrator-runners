import type { AgentInfo } from 'claude-code'

import type { Runner } from '../types'

const LABEL = {
  starting: '… starting',
  running: '● running',
  done: '✓ done',
  failed: '✗ failed',
  stopped: '■ stopped',
} as const

const elapsed = (ms: number): string => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export const statusText = (
  runners: readonly Runner[],
  agents: readonly AgentInfo[],
  now: number,
): string => {
  if (runners.length === 0) return 'No runners yet. Try /runners 3 <task>.'
  return runners
    .map(runner => {
      const agent = agents.find(one => one.id === runner.agentId)
      const facts = [
        LABEL[runner.status],
        agent?.model ?? runner.model,
        agent && `${agent.tokenCount} tokens`,
        elapsed((runner.endedAt ?? now) - runner.startedAt),
        agent?.cost && `~$${agent.cost.usd.toFixed(2)}`,
      ].filter(Boolean)
      const lines = [`${runner.id}. ${runner.title}`, `   ${facts.join(' · ')}`]
      if (runner.worktree) lines.push(`   ${runner.worktree.path}`)
      if (runner.note) lines.push(`   ${runner.note.split('\n')[0]}`)
      return lines.join('\n')
    })
    .join('\n')
}
