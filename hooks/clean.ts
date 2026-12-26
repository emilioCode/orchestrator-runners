/**
 * `/runners clean`: removes the worktrees in `.claude/worktrees/` that hold
 * nothing to lose, and says why each other one stays. Anything unknown, or any
 * git error, keeps the worktree.
 */

/** How long a worktree that never had a commit of its own is left alone. */
export const NEW_FOR_MS = 24 * 60 * 60 * 1000

export type Git = (
  cwd: string,
  args: readonly string[],
) => Promise<{ exitCode: number | null; stdout: string; stderr: string }>

export type Deps = {
  git: Git
  /** Where a path leads, every link followed; undefined when it leads nowhere. */
  realPath: (path: string) => Promise<string | undefined>
  /** The folders the session is in: its current one and its project root. */
  here: () => Promise<readonly string[]>
  /** The folders a runner or subagent is working in now. */
  busy: () => Promise<readonly string[]>
  now: () => Promise<number>
}

export type Reason =
  | { kind: 'removed' }
  | { kind: 'missing' | 'locked' | 'moved' | 'session' | 'busy' | 'nested' | 'detached' }
  | { kind: 'main' | 'noMain' | 'foreign' | 'submodules' | 'hidden' | 'new' }
  | { kind: 'changes' | 'ignored'; files: string[] }
  | { kind: 'ahead'; count: number }
  | { kind: 'error'; detail: string }

export type Verdict = {
  /** Its path within `.claude/worktrees/`. */
  name: string
  path: string
  branch?: string
  reason: Reason
  /** Regenerable ignored files that went with a removed one. */
  dropped?: string[]
  /** Why its branch outlived a removed worktree. */
  branchKept?: string
}

export type Report = { failed: string } | { verdicts: Verdict[]; main?: string }

export type Entry = {
  path: string
  head?: string
  branch?: string
  isLocked?: true
  isPrunable?: true
}

/**
 * Reads `git worktree list --porcelain`: the main worktree comes first. A path
 * with a line break is read wrong, so it leads nowhere and its worktree stays.
 */
export const readWorktrees = (output: string): Entry[] => {
  const entries: Entry[] = []
  for (const field of output.split('\n')) {
    const space = field.indexOf(' ')
    const label = space < 0 ? field : field.slice(0, space)
    const value = space < 0 ? '' : field.slice(space + 1)
    if (label === 'worktree') entries.push({ path: value })
    const last = entries.at(-1)
    if (!last) continue
    if (label === 'HEAD') last.head = value
    if (label === 'branch') last.branch = value.replace(/^refs\/heads\//, '')
    if (label === 'locked') last.isLocked = true
    if (label === 'prunable') last.isPrunable = true
  }
  return entries
}

/** Whether `path` is the folder or lies under it; both already resolved. */
export const isUnder = (folder: string, path: string): boolean =>
  path === folder || path.startsWith(`${folder}/`)

/** Ignored files that a tool makes again, so that losing them loses nothing. */
export const isDisposable = (path: string): boolean => {
  const parts = path.split('/').filter(Boolean)
  return parts.includes('node_modules') || parts.includes('__pycache__') || parts.at(-1) === '.DS_Store'
}

/**
 * Whether the worktree's own HEAD reflog (`%gd%x09%gs`, newest first) shows
 * no commit made in it and no age past `NEW_FOR_MS`: it may be a session or a
 * runner that has only just started.
 */
export const isNewborn = (reflog: string, now: number): boolean => {
  const entries = reflog
    .split('\n')
    .filter(Boolean)
    .map(line => line.split('\t'))
  if (entries.some(([, subject = '']) => /^(commit|cherry-pick|revert)\b/.test(subject))) return false
  const made = /@\{(\d+)\}/.exec(entries.at(-1)?.[0] ?? '')
  return !made || now - Number(made[1]) * 1000 < NEW_FOR_MS
}

class GitError extends Error {}

const out = async ({ git }: Deps, cwd: string, args: readonly string[]) => {
  const result = await git(cwd, args)
  if (result.exitCode !== 0) {
    throw new GitError(result.stderr.trim().split('\n')[0] || `git ${args[0]}`)
  }
  return result.stdout
}

const exists = async ({ git }: Deps, cwd: string, ref: string) =>
  (await git(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])).exitCode === 0

/** The main branch and the refs that hold it; undefined when it cannot be told. */
const mainBranch = async (deps: Deps, root: string) => {
  const remote = await deps.git(root, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'])
  let name = remote.exitCode === 0 ? remote.stdout.trim().replace(/^refs\/remotes\/origin\//, '') : ''
  if (name === '') {
    const local: string[] = []
    for (const one of ['main', 'master']) {
      if (await exists(deps, root, `refs/heads/${one}`)) local.push(one)
    }
    if (local.length !== 1) return undefined
    name = local[0]!
  }
  const refs: string[] = []
  for (const ref of [`refs/heads/${name}`, `refs/remotes/origin/${name}`]) {
    if (await exists(deps, root, ref)) refs.push(ref)
  }
  return refs.length === 0 ? undefined : { name, refs }
}

/** The repository as it is now; read again right before each removal. */
const survey = async (deps: Deps, cwd: string) => {
  const entries = readWorktrees(await out(deps, cwd, ['worktree', 'list', '--porcelain']))
  const root = entries[0]?.path
  if (root === undefined) throw new GitError('git worktree list')
  const real = await deps.realPath(root)
  if (real === undefined) throw new GitError(root)
  const common = (await out(deps, root, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim()
  const resolved = async (paths: readonly string[]) =>
    Promise.all(paths.map(async one => (await deps.realPath(one)) ?? one))
  return {
    root,
    // With the slash, so that `.claude/worktrees-old` is not taken for it.
    base: `${real}/.claude/worktrees/`,
    entries,
    common,
    main: await mainBranch(deps, root),
    here: await resolved(await deps.here()),
    busy: await resolved(await deps.busy()),
  }
}

type Survey = Awaited<ReturnType<typeof survey>>

/** Why the worktree stays, or `removed` when nothing stands against removing it. */
const judge = async (
  deps: Deps,
  seen: Survey,
  entry: Entry,
): Promise<{ reason: Reason; dropped?: string[] }> => {
  const keep = (reason: Reason) => ({ reason })
  const { path, branch } = entry
  if (entry.isLocked) return keep({ kind: 'locked' })
  if (entry.isPrunable) return keep({ kind: 'missing' })
  const real = await deps.realPath(path)
  if (real === undefined) return keep({ kind: 'missing' })
  if (real !== path || !real.startsWith(seen.base)) return keep({ kind: 'moved' })
  if (seen.here.some(one => isUnder(path, one))) return keep({ kind: 'session' })
  if (seen.busy.some(one => isUnder(path, one))) return keep({ kind: 'busy' })
  if (seen.entries.some(one => one !== entry && isUnder(path, one.path))) return keep({ kind: 'nested' })
  if (branch === undefined) return keep({ kind: 'detached' })
  if (!seen.main) return keep({ kind: 'noMain' })
  if (branch === seen.main.name) return keep({ kind: 'main' })

  const [top, common] = (
    await out(deps, path, ['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir'])
  ).split('\n')
  if (top !== path || common !== seen.common) return keep({ kind: 'foreign' })
  const staged = await out(deps, path, ['ls-files', '-s', '-z'])
  if (staged.split('\0').some(line => line.startsWith('160000 '))) return keep({ kind: 'submodules' })
  // `status` says nothing of changes to these, and removing would lose them.
  const tagged = await out(deps, path, ['ls-files', '-v', '-z'])
  if (tagged.split('\0').some(line => /^([a-z]|S) /.test(line))) return keep({ kind: 'hidden' })

  const status = (
    await out(deps, path, [
      'status',
      '--porcelain',
      '-z',
      '--untracked-files=all',
      '--ignored=matching',
      '--ignore-submodules=none',
    ])
  )
    .split('\0')
    .filter(Boolean)
  const changed = status.filter(line => !line.startsWith('!! '))
  if (changed.length > 0) return keep({ kind: 'changes', files: changed.map(line => line.slice(3)) })
  const ignored = status.map(line => line.slice(3))
  const precious = ignored.filter(one => !isDisposable(one))
  if (precious.length > 0) return keep({ kind: 'ignored', files: precious })

  const count = Number(
    (await out(deps, path, ['rev-list', '--count', 'HEAD', '--not', ...seen.main.refs])).trim(),
  )
  if (count !== 0) return Number.isInteger(count) ? keep({ kind: 'ahead', count }) : keep({ kind: 'error', detail: 'git rev-list' })

  const reflog = await out(deps, path, ['log', '-g', '--date=unix', '--format=%gd%x09%gs', 'HEAD'])
  if (isNewborn(reflog, await deps.now())) return keep({ kind: 'new' })
  return { reason: { kind: 'removed' }, dropped: ignored }
}

const detailOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

const verdictOn = (deps: Deps, seen: Survey, entry: Entry) =>
  judge(deps, seen, entry).catch((error: unknown) => ({
    reason: { kind: 'error', detail: detailOf(error) } as Reason,
    dropped: undefined,
  }))

/** Deletes the removed worktree's branch, never by force; says why it could not. */
const drop = async (deps: Deps, seen: Survey, branch: string): Promise<string | undefined> => {
  const { name, refs } = seen.main!
  try {
    const left = await out(deps, seen.root, ['rev-list', '--count', `refs/heads/${branch}`, '--not', ...refs])
    if (left.trim() !== '0') return 'commits'
    // `-d` checks against the upstream, else HEAD: the main branch's worktree is the best place to ask.
    const at = seen.entries.find(one => one.branch === name && !one.isPrunable)?.path ?? seen.root
    await out(deps, at, ['branch', '-d', '--', branch])
    return undefined
  } catch (error) {
    return detailOf(error)
  }
}

export const clean = async (deps: Deps, cwd: string): Promise<Report> => {
  let first: Survey
  try {
    first = await survey(deps, cwd)
  } catch (error) {
    return { failed: detailOf(error) }
  }
  const listed = first.entries.slice(1).filter(one => one.path.startsWith(first.base))
  const verdicts: Verdict[] = []
  for (const entry of listed) {
    const told = { name: entry.path.slice(first.base.length), path: entry.path, branch: entry.branch }
    let found = await verdictOn(deps, first, entry)
    let seen = first
    if (found.reason.kind === 'removed') {
      // Looked at again: it may have changed while the others were read.
      try {
        seen = await survey(deps, cwd)
        const again = seen.entries.find(one => one.path === entry.path)
        if (!again || again.branch !== entry.branch) {
          found = { reason: { kind: 'moved' }, dropped: undefined }
        } else {
          found = await verdictOn(deps, seen, again)
        }
        if (found.reason.kind === 'removed') {
          await out(deps, seen.root, ['worktree', 'remove', '--', entry.path])
        }
      } catch (error) {
        found = { reason: { kind: 'error', detail: detailOf(error) }, dropped: undefined }
      }
    }
    const branchKept =
      found.reason.kind === 'removed' ? await drop(deps, seen, entry.branch!) : undefined
    verdicts.push({ ...told, reason: found.reason, dropped: found.dropped, branchKept })
  }
  return { verdicts, main: first.main?.name }
}
