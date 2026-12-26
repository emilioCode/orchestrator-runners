import { expect, test } from 'claude-code/testing'

import { readSessionName } from '../hooks/session'

test('reads the name of the session from the listing', async () => {
  expect(
    readSessionName('This session is Fix the login [42ebf5] — the name other sessions use.\n\nPeer sessions (0):'),
  ).toBe('Fix the login')
  expect(readSessionName('Peer sessions (1):\n  other [785781]')).toBe(undefined)
})
