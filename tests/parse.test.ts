import { expect, test } from 'claude-code/testing'

import { parse } from '../hooks/parse'

test('reads a launch, keeping the task as typed', async () => {
  expect(parse(' 4 fix the login\nand its tests ')).toEqual({
    kind: 'launch',
    count: 4,
    task: 'fix the login\nand its tests',
  })
})

test('reads status, stop and help', async () => {
  expect(parse('')).toEqual({ kind: 'help' })
  expect(parse('status')).toEqual({ kind: 'status' })
  expect(parse('panel')).toEqual({ kind: 'panel' })
  expect(parse('clean')).toEqual({ kind: 'clean' })
  expect(parse('clean all').kind).toBe('error')
  expect(parse('lang es')).toEqual({ kind: 'language', language: 'es' })
  expect(parse('stop')).toEqual({ kind: 'stop' })
  expect(parse('stop 2')).toEqual({ kind: 'stop', id: 2 })
})

test('refuses what it cannot run', async () => {
  for (const args of ['0 task', '3', 'fix the login', '-2 task', 'stop two', 'stop 0', 'lang', 'lang fr']) {
    expect(parse(args).kind).toBe('error')
  }
})

test('reads the automatic mode', async () => {
  expect(parse('auto off')).toEqual({ kind: 'auto', isOn: false })
  expect(parse('auto on')).toEqual({ kind: 'auto', isOn: true })
  expect(parse('auto').kind).toBe('error')
})
