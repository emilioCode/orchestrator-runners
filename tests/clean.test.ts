import { expect, test } from 'claude-code/testing'

import { NEW_FOR_MS, clean, isDisposable, isNewborn, isUnder, readWorktrees } from '../hooks/clean'
import type { Deps, Report } from '../hooks/clean'
import { cleanText } from '../hooks/format'
import { textFor } from '../hooks/text'

const NOW = 2_000_000_000_000
const at = (ms: number) => `HEAD@{${Math.floor(ms / 1000)}}`
const OLD = `${at(NOW - 2 * NEW_FOR_MS)}\treset: moving to HEAD\n`
const DIR = '/repo/.claude/worktrees'

type Copy = {
  path?: string
  branch?: string | null
  isLocked?: boolean
  isPrunable?: boolean
  real?: string
  status?: string
  index?: string
  tags?: string
  ahead?: number
  reflog?: string
  common?: string
  failing?: string
  refusesRemove?: boolean
  refusesDelete?: boolean
}

type World = {
  copies: Record<string, Copy>
  here?: string[]
  busy?: string[]
  /** What origin/HEAD points at; '' for none. */
  origin?: string
  locals?: string[]
  /** Runs before each listing, numbered from 1. */
  onList?: (n: number) => void
}

/** A repository at /repo that answers as git would, and records what was run. */
const fake = (world: World) => {
  const ran: string[] = []
  let lists = 0
  const pathOf = (name: string) => world.copies[name]!.path ?? `${DIR}/${name}`
  const ok = (stdout = '') => ({ exitCode: 0, stdout, stderr: '' })
  const no = (stderr = '') => ({ exitCode: 1, stdout: '', stderr })
  const git: Deps['git'] = async (cwd, args) => {
    ran.push(`${cwd} ${args.join(' ')}`)
    const [command] = args
    const found = Object.keys(world.copies).find(name => pathOf(name) === cwd)
    const copy = found === undefined ? undefined : world.copies[found]!
    if (copy?.failing === command) return no(`fatal: ${command} broke`)
    if (args[0] === 'worktree' && args[1] === 'list') {
      world.onList?.(++lists)
      const record = (fields: string[]) => `${fields.join('\n')}\n\n`
      return ok(
        record(['worktree /repo', 'HEAD a', 'branch refs/heads/main']) +
          Object.entries(world.copies)
            .map(([name, one]) =>
              record([
                `worktree ${pathOf(name)}`,
                'HEAD a',
                one.branch === null ? 'detached' : `branch refs/heads/${one.branch ?? name}`,
                ...(one.isLocked ? ['locked in use'] : []),
                ...(one.isPrunable ? ['prunable gone'] : []),
              ]),
            )
            .join(''),
      )
    }
    if (args[0] === 'worktree' && args[1] === 'remove') {
      const name = Object.keys(world.copies).find(one => pathOf(one) === args.at(-1))!
      if (world.copies[name]!.refusesRemove) return no('fatal: it is dirty')
      delete world.copies[name]
      return ok()
    }
    if (command === 'branch') {
      const gone = args.at(-1)!
      return Object.values(world.copies).some(one => one.refusesDelete) ? no('error: not fully merged') : ok(gone)
    }
    if (command === 'symbolic-ref') {
      const origin = world.origin ?? 'main'
      return origin === '' ? no() : ok(`refs/remotes/origin/${origin}\n`)
    }
    if (args.includes('--verify')) {
      const ref = args.at(-1)!.replace('^{commit}', '')
      const locals = world.locals ?? ['main']
      return locals.some(one => ref.endsWith(`/${one}`)) ? ok('a') : no()
    }
    if (args.includes('--show-toplevel')) return ok(`${cwd}\n${copy?.common ?? '/repo/.git'}\n`)
    if (command === 'rev-parse') return ok('/repo/.git\n')
    if (command === 'ls-files') return ok(args.includes('-s') ? (copy?.index ?? '') : (copy?.tags ?? ''))
    if (command === 'status') return ok(copy?.status ?? '')
    if (command === 'rev-list') return ok(`${copy?.ahead ?? 0}\n`)
    if (command === 'log') return ok(copy?.reflog ?? OLD)
    return no(`unexpected ${args.join(' ')}`)
  }
  const deps: Deps = {
    git,
    realPath: async path => {
      const copy = Object.entries(world.copies).find(([name]) => pathOf(name) === path)?.[1]
      return copy?.real ?? path
    },
    here: async () => world.here ?? ['/repo'],
    busy: async () => world.busy ?? [],
    now: async () => NOW,
  }
  const changed = () => ran.filter(one => / worktree remove | branch /.test(one))
  return { deps, ran, changed }
}

const reasons = (report: Report) =>
  'failed' in report ? report.failed : report.verdicts.map(one => [one.name, one.reason.kind])

/** Runs `clean` over one worktree that must stay, and returns why. */
const kept = async (copy: Copy, world: Partial<World> = {}) => {
  const repo = fake({ ...world, copies: { one: copy } })
  const report = await clean(repo.deps, '/repo')
  expect(repo.changed()).toEqual([])
  return 'failed' in report ? report.failed : report.verdicts[0]?.reason.kind
}

test('removes a clean, merged worktree and its branch, with no force', async () => {
  const repo = fake({ copies: { one: {} } })
  const report = await clean(repo.deps, '/repo')
  expect(reasons(report)).toEqual([['one', 'removed']])
  expect(repo.changed()).toEqual([
    `/repo worktree remove -- ${DIR}/one`,
    '/repo branch -d -- one',
  ])
})

test('keeps what holds work', async () => {
  expect(await kept({ status: ' M a.ts\0' })).toBe('changes')
  expect(await kept({ status: '?? new.ts\0' })).toBe('changes')
  expect(await kept({ status: '!! .env\0' })).toBe('ignored')
  expect(await kept({ ahead: 2 })).toBe('ahead')
  expect(await kept({ index: '160000 abc 0\tlib\0' })).toBe('submodules')
  expect(await kept({ tags: 'h config.json\0' })).toBe('hidden')
  expect(await kept({ tags: 'S config.json\0' })).toBe('hidden')
})

test('deletes regenerable ignored files with the worktree, and says so', async () => {
  const repo = fake({ copies: { one: { status: '!! node_modules/\0!! src/.DS_Store\0' } } })
  const report = await clean(repo.deps, '/repo')
  expect(reasons(report)).toEqual([['one', 'removed']])
  expect(cleanText(textFor('en'), report)).toContain('ignored files deleted with it: node_modules/')
})

test('keeps what is locked, missing, detached, or in use', async () => {
  expect(await kept({ isLocked: true })).toBe('locked')
  expect(await kept({ isPrunable: true })).toBe('missing')
  expect(await kept({ branch: null })).toBe('detached')
  expect(await kept({ branch: 'main' })).toBe('main')
  expect(await kept({}, { here: [`${DIR}/one`] })).toBe('session')
  expect(await kept({}, { here: ['/repo', `${DIR}/one/src`] })).toBe('session')
  expect(await kept({}, { busy: [`${DIR}/one`] })).toBe('busy')
})

test('keeps a path that does not lead where git says, or leaves the folder', async () => {
  expect(await kept({ real: '/elsewhere/one' })).toBe('moved')
  expect(await kept({ real: `${DIR}-old/one` })).toBe('moved')
  expect(await kept({ path: `${DIR}/../../out`, real: '/out' })).toBe('moved')
  expect(await kept({ common: '/other/.git' })).toBe('foreign')
})

test('never lists a worktree outside, a lookalike folder included', async () => {
  const repo = fake({ copies: { old: { path: '/repo/.claude/worktrees-old/old' }, far: { path: '/tmp/far' } } })
  expect(reasons(await clean(repo.deps, '/repo'))).toEqual([])
  expect(repo.changed()).toEqual([])
})

test('keeps a worktree that holds another, and removes the inner one only', async () => {
  const repo = fake({
    copies: { one: {}, two: { path: `${DIR}/one/.claude/worktrees/two` } },
  })
  const report = await clean(repo.deps, '/repo')
  expect(reasons(report)).toEqual([
    ['one', 'nested'],
    ['one/.claude/worktrees/two', 'removed'],
  ])
})

test('keeps everything when the main branch cannot be told', async () => {
  expect(await kept({}, { origin: '', locals: ['main', 'master'] })).toBe('noMain')
  expect(await kept({}, { origin: '', locals: ['trunk'] })).toBe('noMain')
  const repo = fake({ copies: { one: {} }, origin: '', locals: ['master'] })
  expect(reasons(await clean(repo.deps, '/repo'))).toEqual([['one', 'removed']])
})

test('keeps a new worktree with no commit of its own for a day', async () => {
  const young = `${at(NOW - 60_000)}\treset: moving to HEAD\n`
  expect(await kept({ reflog: young })).toBe('new')
  expect(await kept({ reflog: '' })).toBe('new')
  const worked = fake({ copies: { one: { reflog: `${at(NOW - 1000)}\tcommit: fix\n${young}` } } })
  expect(reasons(await clean(worked.deps, '/repo'))).toEqual([['one', 'removed']])
  expect(isNewborn(young, NOW)).toBe(true)
  expect(isNewborn(OLD, NOW)).toBe(false)
  expect(isNewborn(`${at(NOW)}\tcheckout: moving from a to commit-fix\n`, NOW)).toBe(true)
})

test('keeps a worktree when git fails or refuses', async () => {
  for (const failing of ['rev-parse', 'ls-files', 'status', 'rev-list', 'log']) {
    expect(await kept({ failing })).toBe('error')
  }
  const repo = fake({ copies: { one: { refusesRemove: true } } })
  expect(reasons(await clean(repo.deps, '/repo'))).toEqual([['one', 'error']])
  expect(repo.changed()).toEqual([`/repo worktree remove -- ${DIR}/one`])
})

test('keeps a worktree that changed between the listing and its removal', async () => {
  const world: World = {
    copies: { one: {} },
    onList: n => {
      if (n === 2) world.copies.one!.status = '?? late.ts\0'
    },
  }
  const repo = fake(world)
  expect(reasons(await clean(repo.deps, '/repo'))).toEqual([['one', 'changes']])
  expect(repo.changed()).toEqual([])
})

test('says so when git will not delete the branch', async () => {
  const world: World = { copies: { one: {}, other: { refusesDelete: true, ahead: 1 } } }
  const report = await clean(fake(world).deps, '/repo')
  expect(cleanText(textFor('es'), report)).toContain('su rama local one se queda')
})

test('removes nothing outside a repository', async () => {
  const repo = fake({ copies: {} })
  const report = await clean(
    { ...repo.deps, git: async () => ({ exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' }) },
    '/nowhere',
  )
  expect(cleanText(textFor('en'), report)).toContain('Nothing was removed')
  expect(cleanText(textFor('es'), report)).toContain('No se eliminó nada')
})

test('reads the listing, and compares folders by whole names', async () => {
  expect(readWorktrees('worktree /a b\nHEAD 1\nbranch refs/heads/x/y\nlocked\n\n')).toEqual([
    { path: '/a b', head: '1', branch: 'x/y', isLocked: true },
  ])
  expect(isUnder('/a/one', '/a/one-two')).toBe(false)
  expect(isUnder('/a/one', '/a/one/src')).toBe(true)
  expect(isDisposable('node_modules.bak/x')).toBe(false)
  expect(isDisposable('web/node_modules/')).toBe(true)
})
