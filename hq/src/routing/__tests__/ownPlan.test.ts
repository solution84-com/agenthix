/**
 * A person's own plan follows the one memory rule (the unit's collaboration safeguards, section 4; *Which model
 * answers*): it serves a conversation only while its owner is its one person and no comment others see has been sent
 * to it, and never a turn in their Private channel of a conversation others are in.
 */
import { describe, expect, it, vi } from 'vitest'
import type { CommentFacts, MemoryRuleDeps } from '../../conversations/memory/memoryRule'

vi.mock('wasp/server', () => ({ prisma: {} }))

import { ownPlanDecision } from '../snapshot'

const FILE = { kind: 'place', loc: { ownerType: 'project', ownerId: 'storefront', workspaceId: null }, path: 'README.md' }

function deps(people: string[], comments: CommentFacts[] = []): MemoryRuleDeps {
  return {
    conversation: async () => ({ home: 'PERSON' }),
    people: async () => people,
    channelPlace: async () => 'person:sam',
    comments: async () => comments,
    personalOwner: async () => null,
    partReaders: async () => people,
  }
}

describe("a person's own plan @SC-2292", () => {
  it('serves a conversation its owner alone is in', async () => {
    expect(await ownPlanDecision('sam', 'c1', deps(['sam']))).toEqual({ allowed: true })
  })

  it('is refused once anyone else is in it, the Private channel included', async () => {
    expect(await ownPlanDecision('sam', 'c1', deps(['sam', 'mia']))).toEqual({ allowed: false, why: 'others-read' })
  })

  it("is refused in a conversation of one person once a comment others see was sent to it", async () => {
    const sent = { file: FILE, conversationId: null, channelId: null }
    expect(await ownPlanDecision('sam', 'c1', deps(['sam'], [sent]))).toEqual({ allowed: false, why: 'comment' })
  })

  it('is refused when the conversation cannot be read', async () => {
    const gone = { ...deps(['sam']), conversation: async () => null }
    expect((await ownPlanDecision('sam', 'c1', gone)).allowed).toBe(false)
  })
})
