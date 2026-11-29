/**
 * What the finding and starting reads offer (collaboration, sections 3 and 5; rule R3): *Copy to…* offers only
 * places the caller may work in, never someone else's space; the new-conversation box's agent; and the place a
 * person's pickers read, which is where their turn acts.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../readingRule', () => ({ requireConversationReader: vi.fn() }))
vi.mock('../placesUsed', () => ({ placesAlreadyUsed: vi.fn(), asConversationPlace: (v: string) => {
  const [kind, id] = v.split(':')
  return kind === 'person' ? { type: 'user', id } : { type: 'project', id }
} }))
vi.mock('../../projects/membership', () => ({ mayWorkInProject: vi.fn() }))
vi.mock('../primaryAgent', () => ({ agentChoicesFor: vi.fn() }))
vi.mock('../inbox/projectConversations', () => ({ workedInFor: vi.fn() }))
vi.mock('../members/home', () => ({ workPlaceFor: vi.fn() }))
vi.mock('../places', () => ({ ownPlace: async () => ({ type: 'project', id: 'storefront' }) }))

import { copyPlacesFor, type CopyPlacesDeps } from '../copyPlaces'
import { pickAgent } from '../startDefaults'
import { actingPlaceOf } from '../actingPlace'

const names = new Map([
  ['storefront', { name: 'Storefront', personalSpace: false }],
  ['payments', { name: 'Payments', personalSpace: false }],
  ['lab', { name: 'Lab', personalSpace: false }],
  ['sams-space', { name: 'Sam', personalSpace: true }],
])

function deps(works: string[], used: string[], unseen: string[] = []): CopyPlacesDeps {
  return {
    used: async () => used,
    mayWork: async id => works.includes(id),
    seen: async (_c, place) => !unseen.includes(place),
    projects: async ids => new Map(ids.flatMap(id => (names.has(id) ? [[id, names.get(id)!]] : []))),
  }
}

describe('the places Copy to… offers', () => {
  it('the home and the places the conversation worked in, where the caller may work, then their own space', async () => {
    const offers = await copyPlacesFor('c1', 'storefront', 'mia', deps(['storefront', 'lab'], ['project:payments', 'project:lab', 'project:storefront']))
    expect(offers).toEqual([
      { ownerType: 'project', ownerId: 'storefront', name: 'Storefront' },
      { ownerType: 'project', ownerId: 'lab', name: 'Lab' },
      { ownerType: 'user', ownerId: 'mia', name: 'Your space' },
    ])
  })

  it('never a place the conversation worked in that they may see none of the work of', async () => {
    const offers = await copyPlacesFor('c1', 'storefront', 'mia', deps(['storefront', 'lab'], ['project:lab'], ['project:lab']))
    expect(offers.map(o => o.ownerId)).toEqual(['storefront', 'mia'])
  })

  it('never a project they only view or cannot access, nor anyone else’s own space', async () => {
    const offers = await copyPlacesFor('c1', 'storefront', 'mia', deps([], ['project:payments', 'person:sam', 'project:sams-space']))
    expect(offers).toEqual([{ ownerType: 'user', ownerId: 'mia', name: 'Your space' }])
  })
})

describe('the agent the new-conversation box starts with', () => {
  it('the first preferred agent that is a choice, else the first choice, else none', () => {
    expect(pickAgent(['kernel', 'scout'], ['scout'])).toBe('scout')
    expect(pickAgent(['kernel', 'scout'], ['ledger', null])).toBe('kernel')
    expect(pickAgent([], ['scout'])).toBeNull()
  })
})

describe('where a person’s pickers read', () => {
  const conversation = { id: 'c1', home: 'PROJECT' as const, projectId: 'storefront', openedById: 'sam' }

  it('the home, for someone who can act in it', async () => {
    expect(await actingPlaceOf(conversation, 'sam', async () => 'project:storefront')).toEqual({ type: 'project', id: 'storefront' })
  })

  it('their own space, for a member who cannot act in the home', async () => {
    expect(await actingPlaceOf(conversation, 'leo', async () => 'person:leo')).toEqual({ type: 'user', id: 'leo' })
  })
})
