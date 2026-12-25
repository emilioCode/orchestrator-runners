import type { DiffLine } from '../types'

const MOST_LINES = 2000

// A file may hold anything, and a control character would upset the terminal.
const clean = (text: string): string =>
  text.replaceAll('\t', '  ').replace(/[\u0000-\u001f\u007f-\u009f]/g, '')

/** Reads the unified diff of one file; no lines for a binary one. */
export const readPatch = (output: string): DiffLine[] => {
  const lines: DiffLine[] = []
  let before = 0
  let after = 0
  let isInside = false
  for (const line of output.split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (hunk) {
      if (isInside) lines.push({ kind: 'gap', text: '' })
      before = Number(hunk[1])
      after = Number(hunk[2])
      isInside = true
    } else if (!isInside) {
      continue
    } else if (line.startsWith('+')) {
      lines.push({ kind: 'added', at: after++, text: clean(line.slice(1)) })
    } else if (line.startsWith('-')) {
      lines.push({ kind: 'removed', at: before++, text: clean(line.slice(1)) })
    } else if (line.startsWith(' ')) {
      before += 1
      lines.push({ kind: 'same', at: after++, text: clean(line.slice(1)) })
    }
    if (lines.length >= MOST_LINES) break
  }
  return lines
}

/** Breaks a line too long for the columns, at a space when its second half has one. */
export const wrapLines = (lines: readonly DiffLine[], columns: number): DiffLine[] =>
  lines.flatMap(line => {
    const rows: DiffLine[] = []
    let rest = line.text
    while (rest.length > columns) {
      const space = rest.lastIndexOf(' ', columns - 1) + 1
      const end = space > columns / 2 ? space : columns
      rows.push({ ...line, at: rows.length === 0 ? line.at : undefined, text: rest.slice(0, end) })
      rest = rest.slice(end)
    }
    return [...rows, { ...line, at: rows.length === 0 ? line.at : undefined, text: rest }]
  })
