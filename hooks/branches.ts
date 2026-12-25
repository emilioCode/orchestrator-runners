import type { Change, Lately, Runner, Touched } from '../types'
import { isActive } from './format'

export type FileBranch = Omit<Change, 'kind'> & { kind: Change['kind'] | 'read' }

/** One row of the tree, after the lines that tie it to the rows above. */
export type Branch = { lines: string; runner: Runner } & (
  | { row: 'runner'; isExpanded: boolean }
  | { row: 'lately'; lately: Lately }
  | { row: 'file'; file: FileBranch }
  | { row: 'empty' }
)

/** The runners as branches of the orchestrator, with the files of the expanded ones. */
export const branches = (
  runners: readonly Runner[],
  files: Readonly<Record<string, Touched>>,
  expanded: readonly number[],
): Branch[] =>
  runners.flatMap((runner, i): Branch[] => {
    const isLast = i === runners.length - 1
    const isExpanded = expanded.includes(runner.id)
    const stem = isLast ? '  ' : '│ '
    const touched = files[runner.id]
    const head: Branch = { row: 'runner', lines: isLast ? '└ ' : '├ ', runner, isExpanded }
    if (!isExpanded) {
      const lately = isActive(runner) ? touched?.lately : undefined
      return lately ? [head, { row: 'lately', lines: `${stem}  `, runner, lately }] : [head]
    }
    const changed = new Set(touched?.changes.map(one => one.path))
    const list: FileBranch[] = [
      ...(touched?.changes ?? []),
      ...(touched?.reads ?? [])
        .filter(path => !changed.has(path))
        .map(path => ({ path, kind: 'read' as const })),
    ]
    if (list.length === 0) return [head, { row: 'empty', lines: `${stem}└ `, runner }]
    return [
      head,
      ...list.map((file, k): Branch => ({
        row: 'file',
        lines: `${stem}${k === list.length - 1 ? '└ ' : '├ '}`,
        runner,
        file,
      })),
    ]
  })
