/** The only commands whose approval lasts for the session; every other one asks each time. */
export type Rememberable =
  | { kind: 'git push'; remote: string; from: string; to: string }
  | { kind: 'gh pr create' }
  | { kind: 'gh pr edit' }

/**
 * Splits a line of plain commands into words, or gives nothing when it holds
 * anything else: a variable, `$(…)`, a pipe, a redirection, a pattern, an escape.
 */
const plainCommands = (line: string): string[][] | undefined => {
  const commands: string[][] = []
  let words: string[] = []
  let word: string | undefined
  let quote = ''
  const endWord = () => {
    if (word !== undefined) words.push(word)
    word = undefined
  }
  const endCommand = () => {
    endWord()
    if (words.length > 0) commands.push(words)
    words = []
  }
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!
    if (quote !== '') {
      if (char === quote) quote = ''
      else if (quote === '"' && '$`\\'.includes(char)) return undefined
      else word += char
    } else if (char === '"' || char === "'") {
      quote = char
      word ??= ''
    } else if (char === ' ' || char === '\t') endWord()
    else if (char === ';' || char === '\n') endCommand()
    else if (char === '&' || char === '|') {
      if (line[++i] !== char) return undefined
      endCommand()
    } else if (/[\w@%+:,./=-]/.test(char)) {
      // zsh reads a word that begins with `=` as the path of a program.
      if (char === '=' && word === undefined) return undefined
      word = (word ?? '') + char
    } else return undefined
  }
  if (quote !== '') return undefined
  endCommand()
  return commands
}

/** Splits options from the rest; nothing when one is not listed or lacks its value. */
const positionals = (args: readonly string[], flags: ReadonlySet<string>, valued: ReadonlySet<string>): string[] | undefined => {
  const rest: string[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (!arg.startsWith('-')) rest.push(arg)
    else if (valued.has(arg)) {
      if (++i >= args.length) return undefined
    } else if (!flags.has(arg) && !(arg.startsWith('--') && arg.includes('=') && valued.has(arg.slice(0, arg.indexOf('='))))) {
      return undefined
    }
  }
  return rest
}

const NONE: ReadonlySet<string> = new Set()
const PUSH_FLAGS = new Set(['-u', '--set-upstream', '-q', '--quiet', '-v', '--verbose', '--progress', '--porcelain'])
const CREATE_FLAGS = new Set(['-d', '--draft', '-f', '--fill', '--fill-first', '--fill-verbose', '--no-maintainer-edit'])
// Not the options that read a file: what they publish is not in the command.
const CREATE_VALUED = new Set(['-t', '--title', '-b', '--body', '-B', '--base', '-H', '--head', '-l', '--label', '-a', '--assignee', '-r', '--reviewer', '-m', '--milestone', '-p', '--project'])
const EDIT_FLAGS = new Set(['--remove-milestone'])
const EDIT_VALUED = new Set(['-t', '--title', '-b', '--body', '-B', '--base', '-m', '--milestone', ...['label', 'assignee', 'reviewer', 'project'].flatMap(one => [`--add-${one}`, `--remove-${one}`])])

const MAIN = new Set(['main', 'master'])

/** The branch a side of a refspec names; nothing for a tag, a commit, HEAD or anything unclear. */
const branchOf = (ref: string): string | undefined => {
  const name = ref.replace(/^refs\/heads\//, '')
  return /^[A-Za-z0-9][\w.-]*(\/[A-Za-z0-9_][\w.-]*)*$/.test(name) &&
    !/\.\.|\.(\/|$)|\.lock(\/|$)/.test(name) &&
    // Git completes these to another ref: `heads/main` is `main`.
    !/^(refs|heads|tags|remotes|notes)(\/|$)/i.test(name) &&
    !/^(\w+_)?head$/i.test(name)
    ? name
    : undefined
}

const pushOf = (args: readonly string[]): Rememberable | undefined => {
  const rest = positionals(args, PUSH_FLAGS, NONE)
  if (rest?.length !== 2) return undefined
  const [remote, refspec] = rest as [string, string]
  const sides = refspec.split(':')
  // A name, never an address or a path.
  if (!/^[A-Za-z0-9][\w-]*$/.test(remote) || sides.length > 2) return undefined
  const from = sides.length === 2 && sides[0] === 'HEAD' ? 'HEAD' : branchOf(sides[0]!)
  const to = branchOf(sides.at(-1)!)
  return from === undefined || to === undefined || MAIN.has(to.toLowerCase())
    ? undefined
    : { kind: 'git push', remote, from, to }
}

const rememberableOf = (words: readonly string[]): Rememberable | undefined => {
  if (words[0] === 'git' && words[1] === 'push') return pushOf(words.slice(2))
  if (words[0] !== 'gh' || words[1] !== 'pr') return undefined
  if (words[2] === 'create') {
    return positionals(words.slice(3), CREATE_FLAGS, CREATE_VALUED)?.length === 0 ? { kind: 'gh pr create' } : undefined
  }
  if (words[2] === 'edit') {
    const rest = positionals(words.slice(3), EDIT_FLAGS, EDIT_VALUED)
    // An address may name another repository.
    return rest && (rest.length === 0 || (rest.length === 1 && /^\d+$/.test(rest[0]!))) ? { kind: 'gh pr edit' } : undefined
  }
  return undefined
}

/** Commands that may go beside a remembered one: they change neither the folder nor the remotes. */
const isInert = ([name, verb]: readonly string[]) =>
  name === 'echo' || name === 'pwd' || name === 'ls' || name === 'true' ||
  (name === 'git' && (verb === 'status' || verb === 'add' || verb === 'commit'))

/**
 * What a line would need remembered to run without a question. Nothing when any
 * command in it is neither one of those nor known to be harmless beside them.
 */
export const readRememberable = (line: string): { needs: Rememberable[]; isAlone: boolean } | undefined => {
  const commands = plainCommands(line)
  if (!commands) return undefined
  const needs: Rememberable[] = []
  for (const words of commands) {
    const one = rememberableOf(words)
    if (one) needs.push(one)
    else if (!isInert(words)) return undefined
  }
  return needs.length > 0 ? { needs, isAlone: commands.length === 1 } : undefined
}

/** Runs git where the command would run; nothing when it fails. */
export type AskGit = (args: readonly string[]) => Promise<string | undefined>

type Setting = { key: string; value: string }

const settingsOf = async (git: AskGit): Promise<Setting[] | undefined> => {
  const text = await git(['config', '--null', '--get-regexp', '^(push|submodule|remote)\\.'])
  return text?.split('\0').filter(Boolean).map(entry => {
    const at = entry.indexOf('\n')
    return at < 0 ? { key: entry, value: 'true' } : { key: entry.slice(0, at), value: entry.slice(at + 1) }
  })
}

const PLAIN_REMOTE = new Set(['url', 'pushurl', 'fetch', 'gh-resolved', 'tagopt', 'prune', 'prunetags', 'followremotehead'])

/** Whether the settings leave a push to do just what its command says. */
const isPlainPush = (settings: readonly Setting[], remote: string) =>
  settings.every(({ key, value }) => {
    if (key === 'push.default') return ['simple', 'current', 'matching', 'nothing'].includes(value)
    if (key === 'push.autosetupremote') return true
    if (key === 'submodule.recurse') return value === 'false'
    if (key.startsWith(`remote.${remote}.`)) return PLAIN_REMOTE.has(key.slice(remote.length + 8))
    // Such as `push.followTags`, which sends tags too.
    return !key.startsWith('push.')
  })

/**
 * What an approval of the command stands for: its kind and where it goes, as git
 * says now. Nothing when git cannot tell, or would send it to the main branch.
 */
export const approvalOf = async (one: Rememberable, git: AskGit): Promise<string | undefined> => {
  const settings = await settingsOf(git)
  if (!settings) return undefined
  if (one.kind !== 'git push') {
    // `gh` picks the repository from these.
    const remotes = settings.filter(({ key }) => /^remote\..*\.(url|pushurl|gh-resolved)$/.test(key))
    return remotes.length > 0 ? JSON.stringify([one.kind, remotes]) : undefined
  }
  const { remote, from, to } = one
  if (!isPlainPush(settings, remote)) return undefined
  const urls = await git(['remote', 'get-url', '--push', '--all', remote])
  const prefix = `refs/remotes/${remote}/`
  const main = (await git(['symbolic-ref', '--quiet', `${prefix}HEAD`]))?.trim()
  if (!urls?.trim() || !main?.startsWith(prefix)) return undefined
  if (main.slice(prefix.length).toLowerCase() === to.toLowerCase()) return undefined
  const names = [...new Set([from, to])].filter(name => name !== 'HEAD')
  const refs = (await git(['for-each-ref', '--format=%(refname)', ...names.flatMap(name => [`refs/heads/${name}`, `refs/tags/${name}`])]))?.split('\n')
  // A name that is also a tag, or no branch at all, may not land on a branch.
  if (!refs || names.some(name => refs.includes(`refs/tags/${name}`))) return undefined
  if (from !== 'HEAD' && !refs.includes(`refs/heads/${from}`)) return undefined
  return JSON.stringify([one.kind, remote, urls.trim()])
}
