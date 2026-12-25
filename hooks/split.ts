export type Part = { title: string; prompt: string }

export const SPLIT_SCHEMA = {
  type: 'object',
  properties: {
    parts: {
      type: 'array',
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, prompt: { type: 'string' } },
        required: ['title', 'prompt'],
        additionalProperties: false,
      },
    },
  },
  required: ['parts'],
  additionalProperties: false,
} as const

const MAX_FILES = 400

export const splitPrompt = (count: number, task: string, files: readonly string[]): string =>
  [
    `Split this coding task into ${count} independent parts that ${count} agents will do at the same time, each in its own copy of the repository.`,
    'Two parts must not edit the same file. No part may depend on the result of another.',
    `If the task does not divide into ${count} useful parts, return fewer.`,
    'title: at most five words. prompt: complete instructions, since the agent sees nothing else. Write both in the language of the task.',
    `<task>\n${task}\n</task>`,
    `<files>\n${files.slice(0, MAX_FILES).join('\n')}\n</files>`,
  ].join('\n\n')

/** Reads the model's reply; undefined when it is not a usable list of parts. */
export const readParts = (text: string, count: number): Part[] | undefined => {
  let reply: unknown
  try {
    reply = JSON.parse(text)
  } catch {
    return undefined
  }
  const parts = (reply as { parts?: unknown } | null)?.parts
  if (!Array.isArray(parts)) return undefined
  const usable = parts.filter(
    (part): part is Part =>
      typeof part?.title === 'string' &&
      typeof part?.prompt === 'string' &&
      part.prompt.trim() !== '',
  )
  // More parts than runners would silently drop work, so that reply is refused.
  return usable.length === 0 || usable.length !== parts.length || usable.length > count
    ? undefined
    : usable
}

export const runnerPrompt = (task: string, part: Part, others: readonly Part[]): string =>
  [
    part.prompt,
    `This is one part of a larger task: ${task}`,
    others.length > 0
      ? `Other agents are doing these parts, so leave them alone:\n${others.map(o => `- ${o.title}`).join('\n')}`
      : '',
    'You work in your own git worktree, the current directory. Edit files only inside it. Do not commit, push or switch branches: the person reviews your changes there.',
    'Finish with a short summary of what you changed.',
  ]
    .filter(Boolean)
    .join('\n\n')
