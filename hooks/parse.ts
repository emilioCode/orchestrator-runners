import type { Language } from '../types'

export type RunnersCommand =
  | { kind: 'help' }
  | { kind: 'status' }
  | { kind: 'panel' }
  | { kind: 'clean' }
  | { kind: 'auto'; isOn: boolean }
  | { kind: 'language'; language: Language }
  | { kind: 'stop'; id?: number }
  | { kind: 'launch'; count: number; task: string }
  | { kind: 'error'; error: 'count' | 'zero' | 'task' | 'id' | 'language' | 'auto' }

/** Reads what was typed after `/runners`. */
export const parse = (args: string): RunnersCommand => {
  const text = args.trim()
  if (text === '' || text === 'help') return { kind: 'help' }
  if (text === 'status') return { kind: 'status' }
  if (text === 'panel') return { kind: 'panel' }
  if (text === 'clean') return { kind: 'clean' }

  const auto = /^auto(?:\s+(\S+))?$/.exec(text)
  if (auto) {
    return auto[1] === 'on' || auto[1] === 'off'
      ? { kind: 'auto', isOn: auto[1] === 'on' }
      : { kind: 'error', error: 'auto' }
  }

  const language = /^lang(?:\s+(\S+))?$/.exec(text)
  if (language) {
    return language[1] === 'en' || language[1] === 'es'
      ? { kind: 'language', language: language[1] }
      : { kind: 'error', error: 'language' }
  }

  const stop = /^stop(?:\s+(\S+))?$/.exec(text)
  if (stop) {
    if (stop[1] === undefined) return { kind: 'stop' }
    const id = Number(stop[1])
    return Number.isInteger(id) && id > 0
      ? { kind: 'stop', id }
      : { kind: 'error', error: 'id' }
  }

  const launch = /^(\d+)(?:\s+([\s\S]+))?$/.exec(text)
  if (!launch) {
    return { kind: 'error', error: 'count' }
  }
  const count = Number(launch[1])
  if (count < 1) return { kind: 'error', error: 'zero' }
  if (!launch[2]) return { kind: 'error', error: 'task' }
  return { kind: 'launch', count, task: launch[2] }
}
