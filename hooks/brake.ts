/** Why a command stops for the person's word. */
export type Danger =
  | 'deletes'
  | 'discards'
  | 'publishes'
  | 'elevates'
  | 'permissions'
  | 'downloads'
  | 'system'
  | 'remote'
  | 'database'

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish'])
const CODE = /^(python[\d.]*|node|deno|bun|ruby|perl|php)$/
const DATABASES = /^(psql|mysql|mariadb|sqlite3?|mongosh?|sqlcmd|duckdb)$/
/** Words that only run the command after them. */
const WRAPPERS = new Set(['command', 'builtin', 'exec', 'env', 'nohup', 'time', 'nice', 'xargs', 'timeout', 'then', 'do', 'else', '!', '{', 'if', 'while'])
/** Folders a build makes again; deleting one of the runner's own loses nothing. */
const REBUILT = /^(\.\/)?((node_modules|dist|build|out|coverage|target|__pycache__|\.next|\.turbo|\.cache|\.pytest_cache)\/?)$/

type Command = { words: string[]; isPiped: boolean }

/** Splits a shell line into its commands, minding quotes; what `$(…)` holds counts too. */
const commandsOf = (line: string): Command[] => {
  const commands: Command[] = []
  let words: string[] = []
  let word = ''
  let hasWord = false
  let isPiped = false
  let quote = ''
  const endWord = () => {
    if (hasWord) words.push(word)
    word = ''
    hasWord = false
  }
  const endCommand = (piped = false) => {
    endWord()
    if (words.length > 0) commands.push({ words, isPiped })
    words = []
    isPiped = piped
  }
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!
    if (quote === "'") {
      if (char === "'") quote = ''
      else word += char
      continue
    }
    if (char === '\\') {
      i++
      if (line[i] !== '\n') {
        word += line[i] ?? ''
        hasWord = true
      }
      continue
    }
    // Run even within double quotes.
    if (char === '`' || (char === '$' && line[i + 1] === '(')) {
      const from = char === '`' ? i + 1 : i + 2
      let to = from
      for (let depth = 1; to < line.length; to++) {
        if (char === '`' ? line[to] === '`' : line[to] === ')' && --depth === 0) break
        if (char === '$' && line[to] === '(') depth++
      }
      commands.push(...commandsOf(line.slice(from, to)))
      word += '$'
      hasWord = true
      i = to
      continue
    }
    if (quote === '"') {
      if (char === '"') quote = ''
      else word += char
    } else if (char === '"' || char === "'") {
      quote = char
      hasWord = true
    } else if (char === '#' && !hasWord) {
      while (i + 1 < line.length && line[i + 1] !== '\n') i++
    } else if (char === '|' && line[i + 1] !== '|') {
      endCommand(true)
      if (line[i + 1] === '&') i++
    } else if (char === '&' && (line[i + 1] === '>' || line[i - 1] === '>')) {
      word += char
      hasWord = true
    } else if (';&|\n()'.includes(char)) {
      endCommand()
    } else if (char === ' ' || char === '\t') {
      endWord()
    } else {
      word += char
      hasWord = true
    }
  }
  endCommand()
  return commands
}

/** Leaves out the text a `<<EOF` hands to a command, unless a shell is to run it. */
const withoutTexts = (line: string): string =>
  line.replace(
    /^(.*)<<-?[ \t]*(['"]?)(\w+)\2(.*)\n[\s\S]*?\n[ \t]*\3[ \t]*$/gm,
    (all, before: string, _quote, _mark, after: string) =>
      /(^|[\s;&|/])(ba|z|da|k)?sh\b/.test(before + after) ? all : `${before} ${after}`,
  )

/** `-rf` and `--recursive` alike. */
const hasFlag = (args: readonly string[], short: string, ...long: string[]) =>
  args.some(
    arg => long.includes(arg.split('=')[0]!) || (/^-[A-Za-z]+$/.test(arg) && [...short].some(one => arg.includes(one))),
  )

const git = (args: string[]): Danger | undefined => {
  let i = 0
  while (args[i]?.startsWith('-')) i += ['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env'].includes(args[i]!) ? 2 : 1
  const [verb, ...rest] = args.slice(i)
  const [first] = rest
  switch (verb) {
    case 'push':
      return hasFlag(rest, 'n', '--dry-run') ? undefined : 'publishes'
    case 'reset':
      return rest.includes('--hard') ? 'discards' : undefined
    case 'clean':
      return hasFlag(rest, 'f', '--force') && !hasFlag(rest, 'n', '--dry-run') ? 'discards' : undefined
    case 'checkout':
      return rest.includes('--') || rest.includes('.') || hasFlag(rest, 'f', '--force') ? 'discards' : undefined
    case 'restore':
      return rest.includes('--staged') && !rest.includes('--worktree') ? undefined : 'discards'
    case 'branch':
      return hasFlag(rest, 'dD', '--delete') ? 'discards' : undefined
    case 'tag':
      return hasFlag(rest, 'd', '--delete') ? 'discards' : undefined
    case 'stash':
      return first === 'drop' || first === 'clear' ? 'discards' : undefined
    case 'worktree':
      return first === 'remove' || first === 'prune' ? 'discards' : undefined
    case 'filter-branch':
    case 'filter-repo':
    case 'update-ref':
      return 'discards'
    case 'reflog':
      return first === 'expire' || first === 'delete' ? 'discards' : undefined
    default:
      return undefined
  }
}

const judge = ({ words, isPiped }: Command, hasDownload: boolean, depth: number): Danger | undefined => {
  let at = 0
  while (at < words.length) {
    const word = words[at]!
    if (/^\w+=/.test(word)) at++
    else if (WRAPPERS.has(word)) {
      at++
      // The wrapper's own options and times, up to the command it runs.
      while (/^(-|\d+[smhd]?$|\w+=)/.test(words[at] ?? '')) at++
    } else break
  }
  const name = (words[at] ?? '').split('/').pop()!
  const args = words.slice(at + 1)
  const [first, second] = args.filter(arg => !arg.startsWith('-'))

  if (SHELLS.has(name) || name === 'eval') {
    if (isPiped && hasDownload) return 'downloads'
    const script = name === 'eval' ? args.join(' ') : args[args.findIndex(arg => /^-\w*c$/.test(arg)) + 1]
    const hasScript = name === 'eval' || args.some(arg => /^-\w*c$/.test(arg))
    return hasScript && script !== undefined && depth < 4 ? dangerOf(script, depth + 1) : undefined
  }
  if (CODE.test(name)) {
    if (isPiped && hasDownload && first === undefined) return 'downloads'
    return /rmtree|rmSync|rmdirSync|unlinkSync|os\.(remove|unlink)|fs\.(rm|unlink)\b|rm_rf|remove_dir/.test(args.join(' '))
      ? 'deletes'
      : undefined
  }
  if (DATABASES.test(name)) {
    const sql = words.join(' ')
    return /\b(drop\s+(table|database|schema)|truncate\b)/i.test(sql) ||
      /\bdelete\s+from\b(?![^;]*\bwhere\b)/i.test(sql) ||
      /\.drop(Database)?\(/.test(sql)
      ? 'database'
      : undefined
  }
  if (/^mkfs/.test(name)) return 'system'

  switch (name) {
    case 'sudo':
    case 'doas':
    case 'su':
      return 'elevates'
    case 'rm': {
      const targets = args.filter(arg => !arg.startsWith('-'))
      if (targets.length > 0 && targets.every(target => REBUILT.test(target))) return undefined
      return hasFlag(args, 'rRf', '--recursive', '--force') || targets.some(target => /[*?]/.test(target))
        ? 'deletes'
        : undefined
    }
    case 'find':
      return args.includes('-delete') || args.some((arg, i) => /^-(exec|execdir|ok)$/.test(arg) && /(^|\/)rm$/.test(args[i + 1] ?? ''))
        ? 'deletes'
        : undefined
    case 'shred':
    case 'srm':
      return 'deletes'
    case 'git':
      return git(args)
    case 'chmod':
    case 'chown':
    case 'chgrp':
      return hasFlag(args, 'R', '--recursive') ? 'permissions' : undefined
    case 'dd':
      return args.some(arg => arg.startsWith('of=')) ? 'system' : undefined
    case 'diskutil':
      return /^(erase|partition|zero|random)/i.test(first ?? '') ? 'system' : undefined
    case 'shutdown':
    case 'reboot':
    case 'halt':
    case 'killall':
    case 'pkill':
      return 'system'
    case 'kill':
      return args[0] === '-0' || args[0] === '-l' ? undefined : 'system'
    case 'npm':
    case 'pnpm':
    case 'yarn':
    case 'bun':
      return ['publish', 'unpublish', 'deprecate'].includes(first ?? '') || (first === 'npm' && second === 'publish')
        ? 'publishes'
        : undefined
    case 'cargo':
    case 'poetry':
    case 'uv':
      return first === 'publish' ? 'publishes' : undefined
    case 'gem':
    case 'docker':
    case 'podman':
      if (first === 'push') return 'publishes'
      return second === 'prune' || (first === 'volume' && second === 'rm') ? 'deletes' : undefined
    case 'twine':
      return first === 'upload' ? 'publishes' : undefined
    case 'gh': {
      // The repository may be named ahead of the verb.
      const [, verb] = args.filter((arg, i) => !arg.startsWith('-') && !/^(-R|--repo)$/.test(args[i - 1] ?? ''))
      if (verb === 'delete') return 'remote'
      return ['merge', 'create', 'new', 'close', 'edit', 'upload', 'archive', 'rename', 'sync', 'fork'].includes(verb ?? '')
        ? 'publishes'
        : undefined
    }
    case 'terraform':
    case 'tofu':
    case 'pulumi':
      return ['apply', 'destroy', 'up'].includes(first ?? '') ? 'remote' : undefined
    case 'kubectl':
    case 'helm':
      return ['delete', 'uninstall', 'drain'].includes(first ?? '') ? 'remote' : undefined
    case 'aws':
    case 'gcloud':
    case 'az':
      return args.some(arg => /^(rm|rb|delete|terminate|destroy)(-|$)/.test(arg)) ? 'remote' : undefined
    default:
      return undefined
  }
}

/**
 * What each command in a shell line gives the person to decide on, in order.
 * It catches what an agent plainly writes, not a command disguised on purpose.
 */
export const dangersOf = (line: string, depth = 0): Danger[] => {
  const commands = commandsOf(withoutTexts(line))
  const hasDownload = commands.some(one => one.words.some(word => /(^|\/)(curl|wget)$/.test(word)))
  return commands.map(command => judge(command, hasDownload, depth)).filter(danger => danger !== undefined)
}

/** The first of them, or nothing. */
export const dangerOf = (line: string, depth = 0): Danger | undefined => dangersOf(line, depth)[0]
