/** Whether work may still be done for a person in a conversation (collaboration safeguards, section 6; rule 22). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {} }))

import { stillInConversation, type StandingDeps } from '../standing'

const deps = (facts: Awaited<ReturnType<StandingDeps['facts']>>): StandingDeps => ({ facts: async () => facts })

describe('a person still in a conversation @SC-2275', () => {
  it('is a person with a member row; someone who left or was removed is not', async () => {
    expect(await stillInConversation('c1', 'sam', deps({ home: 'PROJECT', people: ['sam', 'mia'] }))).toBe(true)
    expect(await stillInConversation('c1', 'leo', deps({ home: 'PERSON', people: ['sam', 'mia'] }))).toBe(false)
  })

  it("counts nobody out in a task's conversation, or in one with no person's member row", async () => {
    expect(await stillInConversation('c1', 'leo', deps({ home: 'TASK', people: [] }))).toBe(true)
    expect(await stillInConversation('c1', 'leo', deps({ home: 'PROJECT', people: [] }))).toBe(true)
  })

  it('is nobody in a conversation that is gone', async () => {
    expect(await stillInConversation('c1', 'sam', deps(null))).toBe(false)
  })
})
