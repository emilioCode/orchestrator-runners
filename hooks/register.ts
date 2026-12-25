import type { Register } from 'claude-code'

import { parse } from './parse'

const HELP = [
  '/runners <N> <task>   launch N runners',
  '/runners status       show every runner',
  '/runners stop [id]    stop one runner, or all of them',
].join('\n')

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'runners',
      description: 'Run N subagents in parallel',
    })
    return next(e)
  })

  on('command.run', { command: 'runners' }, async (_, e) => {
    const command = parse(e.args)
    if (command.kind === 'help') return { text: HELP }
    if (command.kind === 'error') return { text: `${command.message}\n\n${HELP}` }
    return { text: `"${command.kind}" is not available yet in this version.` }
  })
}
