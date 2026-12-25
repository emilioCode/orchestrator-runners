import type { Change, Runner, Touched } from '../types'

export const MOST_FILES = 500

/** Reads `git diff --raw --numstat -z --no-renames`: each path's kind, then its lines. */
export const readDiff = (output: string): Change[] => {
  const kinds = new Map<string, Change['kind']>()
  const changes: Change[] = []
  const fields = output.split('\0')
  for (let i = 0; i < fields.length; i += 1) {
    const field = fields[i]!
    if (field.startsWith(':')) {
      const letter = field.at(-1)
      kinds.set(fields[(i += 1)] ?? '', letter === 'A' ? 'new' : letter === 'D' ? 'deleted' : 'edited')
      continue
    }
    const match = /^(\d+|-)\t(\d+|-)\t([^]+)$/.exec(field)
    if (!match) continue
    const [, added, removed, path] = match
    const change: Change = { path: path!, kind: kinds.get(path!) ?? 'edited' }
    // Git counts no lines in a binary file.
    changes.push(added === '-' ? change : { ...change, added: Number(added), removed: Number(removed) })
  }
  return changes.slice(0, MOST_FILES)
}

/** Joins `git ls-files --others -z` with the line counts of `git grep -c -z`. */
export const readUntracked = (paths: string, counts: string): Change[] => {
  const lines = new Map<string, number>()
  for (const [, path, count] of counts.matchAll(/([^\0]+)\0(\d+)\n/g)) lines.set(path!, Number(count))
  return paths
    .split('\0')
    .filter(Boolean)
    .slice(0, MOST_FILES)
    .map(path => {
      const added = lines.get(path)
      return added === undefined ? { path, kind: 'new' } : { path, kind: 'new', added, removed: 0 }
    })
}

/** A path within the folder, with `/` between its parts; undefined outside it. */
export const within = (folder: string, path: string): string | undefined => {
  const [root, full] = [folder, path].map(one => one.replaceAll('\\', '/'))
  return full!.startsWith(`${root}/`) ? full!.slice(root!.length + 1) : undefined
}

export type Conflict = { path: string; ids: number[] }

/** The files that two or more of these runners changed. */
export const conflicts = (
  runners: readonly Runner[],
  files: Readonly<Record<string, Touched>>,
): Conflict[] => {
  const byPath = new Map<string, number[]>()
  for (const { id } of runners) {
    for (const { path } of files[id]?.changes ?? []) {
      byPath.set(path, [...(byPath.get(path) ?? []), id])
    }
  }
  return [...byPath]
    .filter(([, ids]) => ids.length > 1)
    .map(([path, ids]) => ({ path, ids }))
    .sort((a, b) => (a.path < b.path ? -1 : 1))
}

export type TreeLine =
  | { folder: string }
  | (Omit<Change, 'kind'> & { kind: Change['kind'] | 'read'; name: string; isNested: boolean })

/** The files under their folders: those of the root first, and in each the changed before the read. */
export const tree = ({ reads, changes }: Touched): TreeLine[] => {
  const changed = new Set(changes.map(one => one.path))
  const all = [
    ...changes,
    ...reads.filter(path => !changed.has(path)).map(path => ({ path, kind: 'read' as const })),
  ].sort((a, b) => Number(a.kind === 'read') - Number(b.kind === 'read') || (a.path < b.path ? -1 : 1))

  const folders = new Map<string, typeof all>()
  for (const file of all) {
    const folder = file.path.slice(0, file.path.lastIndexOf('/') + 1)
    folders.set(folder, [...(folders.get(folder) ?? []), file])
  }
  return [...folders]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([folder, files]) => [
      ...(folder === '' ? [] : [{ folder }]),
      ...files.map(file => ({
        ...file,
        name: file.path.slice(folder.length),
        isNested: folder !== '',
      })),
    ])
}
