export type Part = { title: string; prompt: string }

export const SPLIT_SCHEMA = {
  type: 'object',
  properties: {
    // Listed first, so that the parts are written against the whole of the task.
    deliverables: { type: 'array', items: { type: 'string' } },
    parts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          prompt: { type: 'string' },
          covers: { type: 'array', items: { type: 'integer' } },
        },
        required: ['title', 'prompt', 'covers'],
        additionalProperties: false,
      },
    },
  },
  required: ['deliverables', 'parts'],
  additionalProperties: false,
} as const

const MAX_FILES = 400

export const splitPrompt = (count: number, task: string, files: readonly string[]): string =>
  [
    `Split this coding task into ${count} independent parts that ${count} agents will do at the same time, each in its own copy of the repository.`,
    'Two parts must not edit the same file. No part may depend on the result of another.',
    'deliverables: everything the task asks for, one entry each. Leave nothing out.',
    `parts: at most ${count}. Together they must do every deliverable: with more deliverables than parts, give a part several. Return fewer than ${count} parts only when there is not enough independent work.`,
    'covers: the positions in deliverables, from 0, that the part does in full.',
    'title: at most five words. prompt: complete instructions, since the agent sees nothing else. Write both in the language of the task.',
    `<task>\n${task}\n</task>`,
    `<files>\n${files.slice(0, MAX_FILES).join('\n')}\n</files>`,
  ].join('\n\n')

const isPart = (part: unknown): part is Part & { covers: number[] } => {
  const { title, prompt, covers } = (part ?? {}) as Record<string, unknown>
  return (
    typeof title === 'string' &&
    typeof prompt === 'string' &&
    prompt.trim() !== '' &&
    Array.isArray(covers)
  )
}

/** So that a question about a command shows the person one plain thing to judge. */
export const PLAIN_COMMANDS =
  'Run simple shell commands, one per call: do not chain them with && or cd to another folder unless the work needs it.'

/**
 * Reads the model's reply. Undefined when it is not a usable list of parts, or
 * when they leave a deliverable undone: launching those would silently drop work.
 */
export const readParts = (text: string, count: number): Part[] | undefined => {
  let reply: unknown
  try {
    reply = JSON.parse(text)
  } catch {
    return undefined
  }
  const { deliverables, parts } = (reply ?? {}) as { deliverables?: unknown; parts?: unknown }
  if (!Array.isArray(deliverables) || deliverables.length === 0) return undefined
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > count) return undefined
  if (!parts.every(isPart)) return undefined
  const covered = new Set(parts.flatMap(part => part.covers))
  if (!deliverables.every((_, i) => covered.has(i))) return undefined
  return parts.map(({ title, prompt }) => ({ title, prompt }))
}

export const runnerPrompt = (task: string, part: Part, others: readonly Part[]): string =>
  [
    part.prompt,
    `This is one part of a larger task: ${task}`,
    others.length > 0
      ? `Other agents are doing these parts, so leave them alone:\n${others.map(o => `- ${o.title}`).join('\n')}`
      : '',
    'You work in your own git worktree, the current directory. Edit files only inside it. Do not commit, push or switch branches: the person reviews your changes there.',
    PLAIN_COMMANDS,
    'Finish with a short summary of what you changed.',
  ]
    .filter(Boolean)
    .join('\n\n')
