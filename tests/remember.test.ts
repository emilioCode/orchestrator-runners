import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { Runner } from '../types'
import { dangerOf, dangersOf } from '../hooks/brake'
import { approvalOf, readRememberable } from '../hooks/remember'

const kinds = (line: string) => readRememberable(line)?.map(one => one.kind)

/** The form Claude writes a long text in. */
const text = (body: string, mark = 'EOF', quote = "'") => `"$(cat <<${quote}${mark}${quote}\n${body}\n${mark}\n)"`

const ACCEPTED: string[][] = [
    ['git push origin feat', 'git push'],
    ['git push -u origin feat/x', 'git push'],
    ['git push origin HEAD:feat', 'git push'],
    ['git push --quiet origin refs/heads/feat:refs/heads/feat', 'git push'],
    ['"git" push \'origin\' feat', 'git push'],
    ['gh pr create --title "A; rm -rf b && c" --body \'costs $5 (`x`)\'', 'gh pr create'],
    ['gh pr create --fill --base=main -d', 'gh pr create'],
    ['gh pr edit 20 --add-label bug', 'gh pr edit'],
    ['gh pr edit --body "two\nlines"', 'gh pr edit'],
    ['git add -A && git commit -m "x" && git push origin feat', 'git push'],
    ['git push origin feat; gh pr create --fill', 'git push', 'gh pr create'],
    // Texts in the form Claude writes them, taken as they stand.
    [`gh pr create --title "x" --body ${text('## What\n\n- Runs `npm test` (twice), "quoted"\n- Closes #3 (#4)')}`, 'gh pr create'],
    [`gh pr create --title ${text('a')} -b ${text('b $(rm -rf x) `rm -rf y` $HOME ${HOME}; rm -rf z && sudo ls', 'BODY')} --draft`, 'gh pr create'],
    [`gh pr edit 3 -t a --body ${text("don't, won't", 'EOF', '"')}`, 'gh pr edit'],
    [`gh pr edit 3 --body ${text('a').replace('\n)', '\n\n)')}`, 'gh pr edit'],
    [`git add -A && git commit -m ${text('fix: a\n\nrm -rf b')} && git push origin feat`, 'git push'],
    [`git commit --message ${text(' EOF\nEOFx')}; git push origin feat`, 'git push'],
    // What Haiku adds by itself.
    ['git push origin feat; echo "EXIT_CODE=$?"', 'git push'],
    ['git push -u origin feat\necho $? "done $?" \'$?\'', 'git push'],
]

test('reads the commands whose approval may last', () => {
  for (const [line, ...found] of ACCEPTED) expect([line, ...(kinds(line!) ?? [])]).toEqual([line, ...found])
})

test('the brake sees no danger in them but those remembered', () => {
  for (const [line, ...found] of ACCEPTED) expect([line, dangersOf(line!)]).toEqual([line, found.map(() => 'publishes')])
})

test('asks where the brake reads a text as a command', () => {
  // The brake ends the text at a line with spaces around the mark, or runs it for a shell it sees named.
  for (const line of [
    `gh pr create --body ${text('a\n EOF\nrm -rf x')}`,
    `gh pr create --title "run sh" --body ${text('rm -rf x')}`,
  ]) {
    expect([line, dangersOf(line).length > 1]).toEqual([line, true])
    expect([line, readRememberable(line)]).toEqual([line, undefined])
  }
})

/** Each of these stops at the brake, and nothing remembered may let it by. */
const ALWAYS = [
  // Where it goes is not in the command, or is the main branch.
  'git push', 'git push origin', 'git push -u origin', 'git push feat',
  'git push origin HEAD', 'git push origin @', 'git push origin head',
  'git push origin main', 'git push origin master', 'git push origin Main', 'git push origin HEAD:main',
  'git push origin feat:main', 'git push origin refs/heads/main', 'git push origin HEAD:refs/heads/main',
  'git push origin heads/main', 'git push origin HEAD:heads/main', 'git push origin refs/heads/heads/main',
  'git push origin feat main', 'git push origin feat other', 'git push origin feat:a:main',
  'git push origin refs/tags/v1', 'git push origin tag v1', 'git push origin HEAD~1:feat', 'git push origin feat^:feat',
  "git push origin 'refs/heads/*:refs/heads/*'", 'git push origin *', 'git push origin feat..x',
  // Another remote, written as an address or a path.
  'git push https://example.com/x.git feat', 'git push git@example.com:x.git feat', 'git push ../other feat',
  'git push /tmp/other feat', 'git push . feat', 'git push --repo=other feat', 'git push --repo other origin feat',
  // What forces, deletes or sends more.
  'git push --force origin feat', 'git push -f origin feat', 'git push origin feat -f', 'git push -uf origin feat',
  'git push -fu origin feat', 'git push --forc origin feat', 'git push --force-with-lease origin feat',
  'git push --force-with-lease=feat origin feat', 'git push --force-if-includes origin feat', 'git push --mirror origin',
  'git push --all origin', 'git push --branches origin', 'git push --delete origin feat', 'git push -d origin feat',
  'git push --tags origin feat', 'git push --follow-tags origin feat', 'git push --prune origin feat',
  'git push origin +feat', 'git push origin +feat:feat', 'git push origin :feat', 'git push origin feat:',
  // Any option it does not know.
  'git push --receive-pack=x origin feat', 'git push --exec=x origin feat', 'git push -o ci.skip origin feat',
  'git push --no-verify origin feat', 'git push --recurse-submodules=on-demand origin feat', 'git push -- origin feat',
  'git push --quiet=x origin feat',
  // Another repository, or other settings.
  'git -C ../x push origin feat', 'git -C../x push origin feat', 'git -c push.default=upstream push origin feat',
  'git --git-dir=../x/.git push origin feat', 'git --git-dir ../x/.git push origin feat',
  'git --work-tree=.. push origin feat', 'git --work-tree .. push origin feat', 'git --namespace a push origin feat',
  'GIT_DIR=../x/.git git push origin feat', 'GIT_SSH_COMMAND=x git push origin feat', 'FOO=1 git push origin feat',
  'env GIT_DIR=../x git push origin feat', 'command git push origin feat', '/tmp/git push origin feat',
  'cd ../x && git push origin feat', 'cd ../x; git push origin feat', 'cd ../x\ngit push origin feat',
  'pushd ../x && git push origin feat', 'export GIT_DIR=x && git push origin feat',
  'git remote set-url origin x && git push origin feat', 'git config push.default upstream && git push origin feat',
  'npm test && git push origin feat', 'source x.sh && git push origin feat',
  // What the shell fills in or sends elsewhere.
  'git push origin $BRANCH', 'git push $REMOTE feat', 'git push origin "$BRANCH"', 'git push origin $(git branch --show-current)',
  'git push origin "$(cat x)"', 'git push origin `cat x`', 'git push origin feat $X', 'git push origin fe\\at',
  'git push origin {feat,main}', 'git push origin feat > log', 'git push origin feat 2>&1 | tail -3', 'git push origin feat | cat',
  'git push origin feat &', '(git push origin feat)', '{ git push origin feat; }', 'if true; then git push origin feat; fi',
  'bash -c "git push origin feat"', "sh -lc 'git push origin feat'", 'eval git push origin feat', 'eval "git push origin feat"',
  'echo origin feat | xargs git push', 'echo "$(git push origin feat)"', 'timeout 60 git push origin feat',
  "git push origin 'feat", 'git push origin feat <<EOF\nx\nEOF', 'git push origin feat # note', 'git push origin feat\r',
  // Beside another danger.
  'git push origin feat && rm -rf x', 'rm -rf x; git push origin feat', 'git push origin feat && git push --force origin feat',
  'git push origin feat\nrm -rf x', 'git push origin feat && git push origin main', 'git push origin feat || npm publish',
  'git push origin feat && gh pr merge 3', 'git push origin feat & rm -rf x', 'git add . && git reset --hard && git push origin feat',
  // `gh` on another repository, from a file, or with what it does not know.
  'gh pr create --fill --repo o/r', 'gh pr create --fill --repo=o/r', 'gh pr create -R o/r --fill', 'gh pr create -Ro/r --fill',
  'gh pr -R o/r create --fill', 'gh -R o/r pr create --fill', 'gh --repo=o/r pr create --fill', 'gh pr --repo o/r edit 3',
  'gh pr edit 3 --repo o/r', 'gh pr edit 3 -R o/r', 'gh pr edit 3 -dR o/r', 'gh pr edit https://github.com/o/r/pull/3',
  'GH_REPO=o/r gh pr create --fill', 'GH_HOST=x gh pr edit 3', 'gh pr create --fill -F /etc/hosts', 'gh pr create --body-file x',
  'gh pr create --title "$(cat x)"', 'gh pr create --title "$X"', 'gh pr create -fd', 'gh pr create --title', 'gh pr new --fill',
  // A text that is not one, or not where a text goes.
  `gh pr create --body ${text('a\nEOF\nrm -rf x')}`, `gh pr create --body ${text('a\nEOF\n)"; rm -rf x; echo "$(cat')}`,
  'gh pr create --body "$(cat <<EOF\n$(rm -rf x)\nEOF\n)"', "gh pr create --body \"$(cat <<-'EOF'\na\nEOF\n)\"",
  "gh pr create --body \"$(cat <<'EOF'\na\nEOF x\n)\"", "gh pr create --body \"$(cat <<'EOF'\na\nEOF)\"",
  "gh pr create --body \"$(cat <<'EOF'\na\nEOF\nrm -rf x\n)\"", "gh pr create --body \"$(cat <<'EOF'\na\nEOF\n); rm -rf x\"",
  "gh pr create --body \"$(cat <<'EOF'\na\n)\"", "gh pr create --body \"$(cat <<'EOF' x\na\nEOF\n)\"",
  "gh pr create --body \"$(cat <<'A' <<'B'\na\nA\nb\nB\n)\"", "gh pr create --body \"$(cat x <<'EOF'\na\nEOF\n)\"",
  "gh pr create --body \"$(tac <<'EOF'\na\nEOF\n)\"", "gh pr create --body \"$(cat <<'EOF' | sh\na\nEOF\n)\"",
  "gh pr create --body $(cat <<'EOF'\na\nEOF\n)", `gh pr create --body x${text('a')}`, `gh pr create --body ${text('a')}x`,
  `gh pr create --body ${text('a')}"$(rm -rf x)"`, `gh pr create --body ${text('a').replaceAll('\n', '\r\n')}`,
  ...['E-F', 'E F', 'EOF.', '1', '', '$X', '*'].map(mark => `gh pr create --body ${text('a', mark)}`),
  `gh pr create --body=${text('a')}`, `gh pr create --base ${text('a')}`, `gh pr create --fill ${text('a')}`, `gh pr edit ${text('3')}`,
  `git push origin ${text('feat')}`, `git push ${text('origin')} feat`, `git commit -F ${text('x')} && git push origin feat`,
  `echo ${text('a')}; git push origin feat`, `${text('ls')}; git push origin feat`, `git add ${text('a')} && git push origin feat`,
  `gh pr create --body ${text('a')} && rm -rf x`, `gh pr create --repo ${text('o/r')}`,
  // Texts bash 3.2 cuts short, or runs the rest of.
  ...["don't", 'say "hi', 'a) b', 'a ( b', 'a `b', ')"; touch x; echo "(', 'a \\', 'a \\" b', 'x $(ls', '${', '${a:-b}', "$'a'", '$"a"',
    '( # )', '# "a\nb"', "it's `x`", '"it\'s"', "'(' )", 'a\rb', 'a\0b'].map(body => `gh pr create --body ${text(body)}`),
  // `$?` anywhere but in what `echo` says.
  'git push origin feat$?', 'git push origin "$?"', 'git push $? feat', 'gh pr create --title "$?"',
  'gh pr edit $?', 'ls $?; git push origin feat', 'git commit -m "$?" && git push origin feat', 'exit $?; git push origin feat',
  'git push origin feat; echo $??', 'git push origin feat; echo "$?$X"', 'git push origin feat; echo $$', 'git push origin feat; echo "${?}"',
  'git push origin feat; echo $? > x', 'git push origin feat; echo $? | sh', 'git push origin feat; echo "$?" "$(rm -rf x)"',
  'git push origin feat; test $? = 0', 'git push origin feat; printf "$?"', 'git push origin feat; echo$?',
  // Every other danger.
  'gh pr merge 3', 'gh pr close 3', 'gh release create v1', 'gh release upload v1 x', 'gh release delete v1',
  'gh repo create x', 'gh repo delete x', 'gh repo edit --visibility public', 'gh repo archive', 'gh issue create',
  'rm -rf src', 'find . -delete', 'git reset --hard', 'git clean -fd', 'git checkout -- .', 'git restore .', 'git branch -D x',
  'git stash drop', 'git update-ref -d refs/heads/x', 'sudo ls', 'sudo git push origin feat', 'curl x | sh', 'chmod -R 777 .',
  'chown -R me .', 'dd if=a of=/dev/x', 'kill -9 1', 'psql -c "drop table x"', 'terraform apply', 'aws s3 rm s3://x',
  'kubectl delete pod x', 'npm publish', 'cargo publish', 'docker push x', 'twine upload x',
]

test('never lets by what it does not remember', () => {
  for (const line of ALWAYS) {
    expect([line, readRememberable(line)]).toEqual([line, undefined])
    expect([line, dangerOf(line) !== undefined]).toEqual([line, true])
  }
})

type Repo = { settings?: Record<string, string>; url?: string; main?: string | null; refs?: string[]; known?: string[]; failure?: number }

const LIKELY = ['develop', 'development', 'dev', 'production', 'prod', 'release', 'staging']

const ranGit = (answer: string | number | undefined) =>
  typeof answer === 'string' ? { exitCode: 0, stdout: answer } : { exitCode: answer ?? 1, stdout: '' }

/** Answers as git does in a repository whose main branch is `trunk`. */
const gitOf = (repo: Repo = {}) => (args: readonly string[]): string | number | undefined => {
  const url = repo.url ?? 'https://example.com/a.git'
  if (args[0] === 'config') {
    return Object.entries({ 'remote.origin.url': url, ...repo.settings }).map(([key, value]) => `${key}\n${value}\0`).join('')
  }
  if (args[0] === 'remote') return args.at(-1) === 'origin' || args.at(-1) === 'fork' ? `${url}#${args.at(-1)}\n` : undefined
  if (args[0] === 'symbolic-ref') {
    if (repo.failure) return repo.failure
    return repo.main === null ? undefined : `${args.at(-1)!.replace(/HEAD$/, '')}${repo.main ?? 'trunk'}\n`
  }
  if (args[0] === 'for-each-ref') {
    const known = (repo.known ?? []).map(name => `refs/remotes/origin/${name}`)
    const refs = repo.refs ?? ['feat', 'other', 'trunk', 'release/1', ...LIKELY].map(name => `refs/heads/${name}`)
    return [...known, ...refs].filter(ref => args.includes(ref)).join('\n')
  }
  return undefined
}

const keyOf = (line: string, repo?: Repo) =>
  approvalOf(readRememberable(line)![0]!, async args => ranGit(gitOf(repo)(args)))

test('an approval of a push stands for its remote, not for its branch', async () => {
  const key = await keyOf('git push origin feat')
  expect(key).toBeDefined()
  expect(await keyOf('git push -u origin HEAD:other')).toBe(key)
  expect((await keyOf('git push fork feat')) === key).toBe(false)
  expect((await keyOf('git push origin feat', { url: 'https://example.com/b.git' })) === key).toBe(false)
  expect((await keyOf('gh pr create --fill')) === (await keyOf('gh pr edit 3'))).toBe(false)
  expect((await keyOf('gh pr create --fill')) === (await keyOf('gh pr create --fill', { url: 'b' }))).toBe(false)
})

test('a push git may take elsewhere has no approval', async () => {
  for (const [line, repo] of [
    ['git push origin trunk', {}],
    ['git push origin HEAD:Trunk', {}],
    ['git push origin feat', { main: null }],
    ['git push origin feat', { refs: [] }],
    ['git push origin feat', { refs: ['refs/heads/feat', 'refs/tags/feat'] }],
    ['git push origin HEAD:v1', { refs: ['refs/tags/v1'] }],
    ['git push origin feat', { settings: { 'push.default': 'upstream' } }],
    ['git push origin feat', { settings: { 'push.default': 'tracking' } }],
    ['git push origin feat', { settings: { 'push.followtags': 'true' } }],
    ['git push origin feat', { settings: { 'push.recursesubmodules': 'on-demand' } }],
    ['git push origin feat', { settings: { 'submodule.recurse': 'true' } }],
    ['git push origin feat', { settings: { 'remote.origin.push': 'refs/heads/feat:refs/heads/trunk' } }],
    ['git push origin feat', { settings: { 'remote.origin.mirror': 'true' } }],
    ['git push nowhere feat', {}],
  ] as [string, Repo][]) expect([line, repo, await keyOf(line, repo)]).toEqual([line, repo, undefined])
  expect(await approvalOf({ kind: 'gh pr create' }, async () => ({ exitCode: 128, stdout: '' }))).toBe(undefined)
})

test('with no HEAD of the remote, its one main or master is the main branch', async () => {
  const at = (known: string[], to = 'feat', more: Repo = {}) => keyOf(`git push origin ${to}`, { main: null, known, ...more })
  expect(await at(['main'])).toBeDefined()
  expect(await at(['master'])).toBeDefined()
  expect(await at(['main'], 'release/1')).toBeDefined()
  // Unknown: neither, both, or a HEAD that names no branch.
  for (const known of [[], ['main', 'master'], ['HEAD', 'main'], ['HEAD']]) expect([known, await at(known)]).toEqual([known, undefined])
  for (const name of ['trunk', ...LIKELY]) {
    expect([name, await at(['main'], name)]).toEqual([name, undefined])
    expect([name, await at(['main'], `HEAD:${name.toUpperCase()}`)]).toEqual([name, undefined])
  }
  // Git failed, which is not the same as having none.
  expect(await at(['main'], 'feat', { failure: 128 })).toBe(undefined)
  // Where the HEAD is known, only that one counts.
  expect(await keyOf('git push origin develop')).toBeDefined()
})

/** A session with two runners at work; a call that reaches the brake's question meets `answer`. */
const session = (on: On, repo: Repo = {}) => {
  const world = {
    repo, id: 's1', language: 'en',
    beneath: { decision: 'allow' } as { decision: 'allow' | 'ask' | 'deny'; reason?: string },
    answer: { behavior: 'allow' } as { behavior: 'allow'; updatedInput?: Record<string, unknown> } | { behavior: 'deny'; message: string } | undefined,
    result: { result: { stdout: '', stderr: '', interrupted: false } } as unknown,
    asked: 0, ran: [] as string[], during: () => {},
  }
  const list = [1, 2].map(id => ({
    id, batch: 1, title: `Part ${id}`, status: 'running', startedAt: 0, agentId: `agent-${id}`, cwd: `/copies/${id}`,
  })) as Runner[]
  mock.store(on)
  on('state.get', { key: 'runners' }, () => ({ value: { value: { shape: 'runners-4', value: list }, version: 1 } }))
  on('session.id', () => ({ value: world.id }))
  on('process.run', (_, e) => {
    return { value: { ...ranGit(gitOf(world.repo)(e.argv.slice(3))), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('tool.check', () => world.beneath)
  on('classic.PermissionRequest', () => {
    world.asked++
    return world.answer ? { decision: world.answer } : {}
  })
  on('tool.run', (_, e) => {
    world.ran.push((e as { command?: string }).command ?? '')
    world.during()
    return world.result as never
  })
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('classic.SessionStart', () => ({}))
  return world
}

/** Runs a command as a runner does, and says whether the brake asked. */
const asks = async ($: Engine, world: ReturnType<typeof session>, command: string, agentId = 'agent-1', input = {}) => {
  const before = world.asked
  await $.tool.call({ tool: 'Bash', command, agentId, ...input } as never)
  return world.asked > before
}

const reasonOf = async ($: Engine, command: string) =>
  $.tool.check({ tool: 'Bash', input: { command }, agentId: 'agent-1', tool_use_id: 'one' } as never)

test('what was allowed asks no more, for any runner', async ($, on) => {
  const world = session(on)
  for (const [first, next] of [
    ['git push origin feat', 'git push -u origin other'],
    ['gh pr create --title a', 'gh pr create --title b'],
    ['gh pr edit 3 --title a', 'gh pr edit 4 --title b'],
  ] as const) {
    expect(await asks($, world, first)).toBe(true)
    expect(await asks($, world, first)).toBe(false)
    expect(await asks($, world, next, 'agent-2')).toBe(false)
  }
  expect(world.ran).toHaveLength(9)
  // Together too, once each was allowed.
  expect(await asks($, world, 'git push origin feat && gh pr create --title c')).toBe(false)
})

test('one approval says nothing of any other command', async ($, on) => {
  const world = session(on)
  expect(await asks($, world, 'git push origin feat')).toBe(true)
  for (const line of ['gh pr create --fill', 'gh pr edit 3', 'git push fork feat', 'git push origin trunk', ...ALWAYS]) {
    world.answer = { behavior: 'deny', message: 'no' }
    expect([line, await asks($, world, line)]).toEqual([line, true])
  }
  world.repo = { url: 'https://example.com/b.git' }
  expect(await asks($, world, 'git push origin feat')).toBe(true)
})

test('what always asks does so again after it was allowed', async ($, on) => {
  const world = session(on)
  for (const line of ALWAYS) {
    expect([line, await asks($, world, line)]).toEqual([line, true])
    expect([line, await asks($, world, line)]).toEqual([line, true])
  }
  // And none of them let a plain one by.
  expect(await asks($, world, 'git push origin feat')).toBe(true)
})

test('an allowed line is remembered when it holds one such command, beside harmless ones', async ($, on) => {
  const world = session(on)
  expect(await asks($, world, 'git push origin feat; echo "EXIT_CODE=$?"')).toBe(true)
  expect(await asks($, world, 'git push origin other', 'agent-2')).toBe(false)
  const create = `gh pr create --title a --body ${text('Runs `rm -rf x` (no)')}`
  expect(await asks($, world, create)).toBe(true)
  expect(await asks($, world, create, 'agent-2')).toBe(false)
  expect(await asks($, world, 'git push origin feat && rm -rf x')).toBe(true)
})

test('an allowed line with two such commands is not remembered', async ($, on) => {
  const world = session(on)
  const line = 'git push origin feat && gh pr create --fill'
  for (const one of [line, line, 'git push origin feat', line, 'gh pr create --fill']) {
    expect([one, await asks($, world, one)]).toEqual([one, true])
  }
  expect(await asks($, world, line)).toBe(false)
})

test('a refusal, no answer, an error and an unfinished command are not remembered', async ($, on) => {
  const world = session(on)
  const line = 'git push origin feat'
  const yes = world.answer
  const fine = world.result
  world.answer = { behavior: 'deny', message: 'no' }
  expect(await asks($, world, line)).toBe(true)
  world.answer = undefined
  expect(await asks($, world, line)).toBe(true)
  expect(world.ran).toEqual([])
  world.answer = yes
  world.result = { deny: 'failed' }
  expect(await asks($, world, line)).toBe(true)
  world.result = { result: { stdout: '', stderr: '', interrupted: true } }
  expect(await asks($, world, line)).toBe(true)
  world.result = { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' } }
  expect(await asks($, world, line)).toBe(true)
  world.result = fine
  expect(await asks($, world, line, 'agent-1', { run_in_background: true })).toBe(true)
  expect(await asks($, world, line)).toBe(true)
  expect(await asks($, world, line)).toBe(false)
})

test('a command changed after the question is not remembered', async ($, on) => {
  const world = session(on)
  world.answer = { behavior: 'allow', updatedInput: { command: 'git push origin other' } }
  expect(await asks($, world, 'git push origin feat')).toBe(true)
  expect(world.ran).toEqual(['git push origin other'])
  world.answer = { behavior: 'allow' }
  expect(await asks($, world, 'git push origin feat')).toBe(true)
  expect(await asks($, world, 'git push origin other')).toBe(false)
})

test('a call that ran with no question of the brake is not remembered', async ($, on) => {
  const world = session(on)
  // The person's own conversation is not the brake's.
  await $.tool.call({ tool: 'Bash', command: 'git push origin feat' } as never)
  expect(world.asked).toBe(0)
  expect(await asks($, world, 'git push origin feat')).toBe(true)
})

test('a command that leaves the sandbox asks each time', async ($, on) => {
  const world = session(on)
  expect(await asks($, world, 'git push origin feat')).toBe(true)
  expect(await asks($, world, 'git push origin feat', 'agent-1', { dangerouslyDisableSandbox: true })).toBe(true)
})

test('the end of the session forgets, a compaction does not', async ($, on) => {
  const world = session(on)
  const line = 'git push origin feat'
  const start = (source: 'clear' | 'resume' | 'compact') => $.classic.SessionStart({ source })
  await asks($, world, line)
  await start('compact')
  expect(await asks($, world, line)).toBe(false)
  for (const forget of [
    () => start('clear'),
    () => start('resume'),
    () => $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } } as never),
    // Another conversation, whatever event brought it.
    async () => { world.id += 'x' },
  ]) {
    await forget()
    expect(await asks($, world, line)).toBe(true)
    expect(await asks($, world, line)).toBe(false)
  }
})

test('a session that ends while the command runs keeps nothing', async ($, on) => {
  const world = session(on)
  world.during = () => { world.id = 's2' }
  expect(await asks($, world, 'git push origin feat')).toBe(true)
  world.during = () => {}
  expect(await asks($, world, 'git push origin feat')).toBe(true)
  expect(await asks($, world, 'git push origin feat')).toBe(false)
})

test('it never allows, and keeps the verdict beneath', async ($, on) => {
  const world = session(on)
  const line = 'git push origin feat'
  await asks($, world, line)
  for (const verdict of [
    { decision: 'allow' as const },
    { decision: 'ask' as const, reason: 'a rule of yours' },
    { decision: 'deny' as const, reason: 'a rule of yours' },
  ]) {
    world.beneath = verdict
    expect(await reasonOf($, line)).toMatchObject(verdict)
  }
})

test('the question says when its answer lasts', async ($, on) => {
  const world = session(on)
  expect((await reasonOf($, 'git push origin feat')).reason).toBe(
    'Runner 1 (Part 1) wants to run a command that publishes outside this computer. If it is allowed, commands like it will not ask again in this session, for any runner: git push to origin, to any branch but the main one',
  )
  for (const line of ['git push origin main', 'git push origin trunk', 'rm -rf src', 'git push origin feat && gh pr create --fill']) {
    expect((await reasonOf($, line)).reason).not.toContain('will not ask again')
  }
  expect((await reasonOf($, 'git push origin feat; echo $?')).reason).toContain('will not ask again')
  world.repo = { main: null }
  expect((await reasonOf($, 'git push origin feat')).reason).not.toContain('will not ask again')
})

test('the question says so in Spanish', async ($, on) => {
  session(on)
  on('state.get', { key: 'language' }, () => ({ value: { value: 'es', version: 1 } }))
  expect((await reasonOf($, 'gh pr create --fill')).reason).toContain(
    'Si se permite, los comandos iguales no volverán a preguntar en esta sesión, para ningún runner: gh pr create en este repositorio',
  )
})

test('turned off, it asks each time and says no more', { options: { brakeRemember: false } }, async ($, on) => {
  const world = session(on)
  expect(await asks($, world, 'git push origin feat')).toBe(true)
  expect(await asks($, world, 'git push origin feat')).toBe(true)
  expect((await reasonOf($, 'git push origin feat')).reason).toBe(
    'Runner 1 (Part 1) wants to run a command that publishes outside this computer',
  )
})
