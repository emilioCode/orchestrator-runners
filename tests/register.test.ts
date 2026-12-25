import { expect, test } from 'claude-code/testing'

test('registers /runners when the session starts', async ($, on) => {
  const names: string[] = []
  on('command.register', (_, e) => {
    names.push(e.name)
    return { value: { command: e.name } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect(names).toEqual(['runners'])
})

test('/runners answers with its help', async $ => {
  const { text } = await $.command.run({
    command: 'runners',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect(text).toContain('/runners <N> <task>')
})
