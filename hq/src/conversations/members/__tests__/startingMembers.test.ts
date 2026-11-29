/** The member rows a conversation starts with (adr-0209; collaboration, *Which model answers*). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))

import { startingMembers } from '../startWith'

describe('the rows a conversation starts with @SC-2275', () => {
  it('make its starter its first admin, then add the people in With as members', () => {
    expect(startingMembers('sam', { people: ['mia'], peopleOnly: false })).toEqual([
      { personId: 'sam', role: 'ADMIN', addedById: 'sam' },
      { personId: 'mia', role: 'MEMBER', addedById: 'sam' },
    ])
  })

  it("keep a model picked before the first message as the starter's own pick, which is what answers them", () => {
    expect(startingMembers('sam', { people: ['mia'], peopleOnly: false }, { model: 'claude-opus-4-5', providerId: 'p1' })).toEqual([
      { personId: 'sam', role: 'ADMIN', addedById: 'sam', modelPick: 'claude-opus-4-5', modelPickProviderId: 'p1' },
      { personId: 'mia', role: 'MEMBER', addedById: 'sam' },
    ])
  })
})
