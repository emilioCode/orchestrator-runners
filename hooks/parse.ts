export type RunnersCommand =
  | { kind: 'help' }
  | { kind: 'status' }
  | { kind: 'panel' }
  | { kind: 'stop'; id?: number }
  | { kind: 'launch'; count: number; task: string }
  | { kind: 'error'; message: string }

/** Reads what was typed after `/runners`. */
export const parse = (args: string): RunnersCommand => {
  const text = args.trim()
  if (text === '' || text === 'help') return { kind: 'help' }
  if (text === 'status') return { kind: 'status' }
  if (text === 'panel') return { kind: 'panel' }

  const stop = /^stop(?:\s+(\S+))?$/.exec(text)
  if (stop) {
    if (stop[1] === undefined) return { kind: 'stop' }
    const id = Number(stop[1])
    return Number.isInteger(id) && id > 0
      ? { kind: 'stop', id }
      : { kind: 'error', message: `"${stop[1]}" is not a runner number.` }
  }

  const launch = /^(\d+)(?:\s+([\s\S]+))?$/.exec(text)
  if (!launch) {
    return { kind: 'error', message: 'Start with how many runners you want.' }
  }
  const count = Number(launch[1])
  if (count < 1) return { kind: 'error', message: 'Use at least 1 runner.' }
  if (!launch[2]) return { kind: 'error', message: 'Say what the runners should do.' }
  return { kind: 'launch', count, task: launch[2] }
}
