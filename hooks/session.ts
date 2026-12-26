/**
 * The name other sessions use to message this one, as ListAgents says it:
 * `This session is <name> [<ref>] — …`. Undefined when it says none.
 */
export const readSessionName = (listing: string): string | undefined =>
  /^This session is (.+) \[[0-9a-f]+\]/m.exec(listing)?.[1]
