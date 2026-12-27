import { describe, expect, it } from 'vitest'
import { columnsOf, heldAs, holderOf, sameHolder, type Holder } from '../holder'

const agent: Holder = { kind: 'agent', agentId: 'a1' }
const codex: Holder = { kind: 'connection', userId: 'u1', connectionId: 'c1', name: 'Codex' }
const blakes: Holder = { kind: 'connection', userId: 'u2', connectionId: 'c2', name: 'Codex' }

describe("a task's agent @SC-2662", () => {
  it('is the same read back as written, and leaves nothing of the one before', () => {
    for (const h of [agent, codex, null]) {
      expect(holderOf(columnsOf(h))).toEqual(h)
      // What the last connected agent said of its work isn't the next one's.
      expect(columnsOf(h)).toMatchObject({ reportedState: null, reportedWhere: null, reportedLink: null, reportedAt: null })
      expect(Object.keys(columnsOf(h)).sort()).toEqual(Object.keys(columnsOf(null)).sort())
    }
    expect(columnsOf(agent)).toMatchObject({ assignedUserId: null, assignedConnectionId: null })
  })

  it('is one connection, whatever it is called now', () => {
    expect(sameHolder(agent, codex)).toBe(false)
    expect(sameHolder(codex, blakes)).toBe(false)
    expect(sameHolder(null, null)).toBe(true)
    expect(sameHolder(codex, { ...codex, name: 'Renamed' } as Holder)).toBe(true)
  })

  it('is one word on a screen, which tells two people’s Codex apart', () => {
    const words = [heldAs({ agentId: 'a1' }), heldAs({ connected: { userId: 'u1', via: 'Codex' } }), heldAs({ connected: { userId: 'u2', via: 'Codex' } }), heldAs({})]
    expect(words).toEqual(['agent:a1', 'connection:u1:Codex', 'connection:u2:Codex', 'none'])
  })
})
