import type { Runner } from '../types'

/** The tool's full name, as the engine lists it. */
export const PROGRESS_TOOL = 'mcp__orchestrator-runners__progress'

export const progressSpec = {
  name: 'progress',
  description:
    'Tells the person how far your part is: how many steps of your plan are done, out of how many.',
  inputSchema: {
    type: 'object',
    properties: {
      done: { type: 'integer', minimum: 0 },
      total: { type: 'integer', minimum: 1 },
    },
    required: ['done', 'total'],
    additionalProperties: false,
  },
  isDeferred: false as const,
  title: 'Progress',
}

/** Sent beside other calls, a report costs the runner no turn of its own. */
export const PROGRESS_REQUEST = [
  `Report your progress with the ${PROGRESS_TOOL} tool, so the person can follow it.`,
  'Plan your part as 3 to 8 steps, each finished with one or two tool calls, such as one file written. Report 0 done with your first tool calls, then report again each time a step is finished.',
  'Always send the report in the same reply as your next tool calls, never alone.',
].join(' ')

/** What a runner reported, or nothing when the numbers make no sense. */
export const readProgress = (input: { done?: unknown; total?: unknown }): Runner['progress'] => {
  const { done, total } = input
  if (!Number.isInteger(done) || !Number.isInteger(total)) return undefined
  const [d, n] = [done as number, total as number]
  return n < 1 || n > 99 || d < 0 ? undefined : { done: Math.min(d, n), total: n }
}

/** Full only once the runner is done: it may still be at work after its last step. */
export const filled = ({ status, progress }: Runner, columns: number): number => {
  if (status === 'done') return columns
  if (!progress) return 0
  return Math.min(columns - 1, Math.floor((progress.done / progress.total) * columns))
}
