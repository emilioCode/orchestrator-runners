import { dangersOf } from './brake'

/** The only commands whose approval lasts for the session; every other one asks each time. */
export type Rememberable =
  | { kind: 'git push'; remote: string; from: string; to: string }
  | { kind: 'gh pr create' }
  | { kind: 'gh pr edit' }

/** `isText`: a whole `"$(cat <<'EOF' … )"`. `hasStatus`: it holds `$?`. */
type Word = { text: string; isText?: true; hasStatus?: true }

/** Whether each quote and parenthesis is closed, with nothing of the kind within quotes. */
const isClosed = (text: string): boolean => {
  const plain = text.replace(/'[^'"`()]*'|"[^'"`()]*"|`[^'"`()]*`/g, '_')
  if (/['"`]/.test(plain)) return false
  let depth = 0
  for (const char of plain) {
    if (char === '(') depth++
    else if (char === ')' && --depth < 0) return false
  }
  return depth === 0
}

/**
 * Whether every shell reads the text as it stands. bash 3.2, the one of macOS,
 * looks for quotes, parentheses and comments in a text within `"$(…)"` even
 * where the mark is quoted, and may cut it short there and run the rest.
 */
const isTame = (text: string): boolean =>
  !/[\\\x00-\x08\x0b-\x1f\x7f]/.test(text) &&
  !/\$(?!\{[A-Za-z_]\w*\})[{['"]/.test(text) &&
  isClosed(text) &&
  // It passes over what follows a `#`, so that must be closed by itself.
  [...text.matchAll(/(?<=^|\s)#(?=(.*))/gm)].every(([, rest]) => isClosed(rest!))

/** The text of a `"$(cat <<'EOF' … )"` that begins at `at`, and where it ends; nothing for any other form. */
const textAt = (line: string, at: number): { text: string; end: number } | undefined => {
  const head = /^"\$\(cat <<(['"])([A-Za-z_]\w*)\1\n/.exec(line.slice(at))
  if (!head) return undefined
  const from = at + head[0].length
  const lines = line.slice(from).split('\n')
  // As a shell does, at the first line that is the mark.
  const last = lines.indexOf(head[2]!)
  const text = lines.slice(0, last).join('\n')
  const foot = /^\n\n?\)"(?=[ \t\n;&|]|$)/
  if (last < 0 || !isTame(text)) return undefined
  const after = from + lines.slice(0, last + 1).join('\n').length
  const tail = foot.exec(line.slice(after))
  return tail ? { text, end: after + tail[0].length } : undefined
}

/**
 * Splits a line of plain commands into words, or gives nothing when it holds
 * anything else: a variable, `$(…)`, a pipe, a redirection, a pattern, an escape.
 */
const plainCommands = (line: string): Word[][] | undefined => {
  const commands: Word[][] = []
  let words: Word[] = []
  let word: string | undefined
  let hasStatus = false
  let quote = ''
  const endWord = () => {
    if (word !== undefined) words.push(hasStatus ? { text: word, hasStatus } : { text: word })
    word = undefined
    hasStatus = false
  }
  const endCommand = () => {
    endWord()
    if (words.length > 0) commands.push(words)
    words = []
  }
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!
    if (char === '$' && line[i + 1] === '?' && quote !== "'") {
      word = (word ?? '') + '$?'
      hasStatus = true
      i++
    } else if (quote !== '') {
      if (char === quote) quote = ''
      else if (quote === '"' && '$`\\'.includes(char)) return undefined
      else word += char
    } else if (char === '"' && word === undefined && line.startsWith('$(', i + 1)) {
      const found = textAt(line, i)
      if (!found) return undefined
      words.push({ text: found.text, isText: true })
      i = found.end - 1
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
const isInert = ([name, verb]: readonly string[]): boolean =>
  name === 'echo' || name === 'pwd' || name === 'ls' || name === 'true' ||
  (name === 'git' && (verb === 'status' || verb === 'add' || verb === 'commit'))

const PR_TEXT = new Set(['-b', '--body', '-t', '--title'])
const COMMIT_TEXT = new Set(['-m', '--message'])

/** Whether a text or a `$?` stands only where it is no more than words. */
const isInPlace = (words: readonly Word[]): boolean => {
  const [name, second, third] = words.map(word => word.text)
  const options =
    name === 'gh' && second === 'pr' && (third === 'create' || third === 'edit') ? PR_TEXT
    : name === 'git' && second === 'commit' ? COMMIT_TEXT
    : NONE
  return words.every((word, i) =>
    word.isText ? options.has(words[i - 1]?.text ?? '') : !word.hasStatus || (i > 0 && name === 'echo'),
  )
}

/**
 * What a line would need remembered to run without a question. Nothing when any
 * command in it is neither one of those nor known to be harmless beside them.
 */
export const readRememberable = (line: string): Rememberable[] | undefined => {
  const commands = plainCommands(line)
  if (!commands) return undefined
  const needs: Rememberable[] = []
  for (const words of commands) {
    if (!isInPlace(words)) return undefined
    const texts = words.map(word => word.text)
    const one = rememberableOf(texts)
    if (one) needs.push(one)
    else if (!isInert(texts)) return undefined
  }
  if (needs.length === 0) return undefined
  // The brake reads the line its own way: where it sees any other danger, it asks.
  const dangers = dangersOf(line)
  return dangers.length === needs.length && dangers.every(danger => danger === 'publishes') ? needs : undefined
}

/** Runs git where the command would run. */
export type AskGit = (args: readonly string[]) => Promise<{ exitCode: number; stdout: string }>

const answerOf = async (git: AskGit, args: readonly string[]): Promise<string | undefined> => {
  const { exitCode, stdout } = await git(args)
  return exitCode === 0 ? stdout : undefined
}

type Setting = { key: string; value: string }

const settingsOf = async (git: AskGit): Promise<Setting[] | undefined> => {
  const text = await answerOf(git, ['config', '--null', '--get-regexp', '^(push|submodule|remote)\\.'])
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

/** Names of a main branch in use, for where git does not say which one it is. */
const LIKELY_MAIN = new Set(['develop', 'development', 'dev', 'trunk', 'production', 'prod', 'release', 'staging'])

/** Whether the branch is not the remote's main one, as far as this copy of the repository tells. */
const isBeside = async (git: AskGit, remote: string, to: string): Promise<boolean> => {
  const prefix = `refs/remotes/${remote}/`
  const name = to.toLowerCase()
  const head = await git(['symbolic-ref', '--quiet', `${prefix}HEAD`])
  if (head.exitCode === 0) {
    const main = head.stdout.trim()
    return main.startsWith(prefix) && main.slice(prefix.length).toLowerCase() !== name
  }
  // 1 says there is none, as after `git init` and a push; any other is a failure.
  if (head.exitCode !== 1) return false
  const known = await answerOf(git, ['for-each-ref', '--format=%(refname)', ...['HEAD', 'main', 'master'].map(one => prefix + one)])
  const [main, ...others] = known?.split('\n').filter(Boolean) ?? []
  // Both, or neither, leave it unknown.
  if (others.length > 0 || (main !== `${prefix}main` && main !== `${prefix}master`)) return false
  return !MAIN.has(name) && !LIKELY_MAIN.has(name)
}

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
  const urls = await answerOf(git, ['remote', 'get-url', '--push', '--all', remote])
  if (!urls?.trim() || !(await isBeside(git, remote, to))) return undefined
  const names = [...new Set([from, to])].filter(name => name !== 'HEAD')
  const refs = (await answerOf(git, ['for-each-ref', '--format=%(refname)', ...names.flatMap(name => [`refs/heads/${name}`, `refs/tags/${name}`])]))?.split('\n')
  // A name that is also a tag, or no branch at all, may not land on a branch.
  if (!refs || names.some(name => refs.includes(`refs/tags/${name}`))) return undefined
  if (from !== 'HEAD' && !refs.includes(`refs/heads/${from}`)) return undefined
  return JSON.stringify([one.kind, remote, urls.trim()])
}
