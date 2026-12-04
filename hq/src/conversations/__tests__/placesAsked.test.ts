/**
 * *Add place…* and `suggest_place` replaced (adr-0207; the unit's collaboration spec, section 6 and *Records and
 * migrations*): a conversation keeps no list of places. Work is admitted in any place the asker and the agent
 * share, for the asker; the rows a person added before are carried forward as places already used, and only read:
 * nothing removes or adds one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  rows: [] as { id: string; placeKind: string; projectId: string | null; userId: string | null; addedById: string; addedAt: Date }[],
  deleted: [] as unknown[],
  created: [] as unknown[],
  home: 'PROJECT',
}))
const standing = vi.hoisted(() => ({ of: new Map<string, 'works' | 'reads'>() }))

vi.mock('wasp/server', async importOriginal => ({
  ...(await importOriginal<typeof import('wasp/server')>()),
  prisma: {
    conversationPlace: {
      findMany: vi.fn(async () => db.rows),
      deleteMany: vi.fn(async (args: unknown) => { db.deleted.push(args); return { count: 0 } }),
      create: vi.fn(async (args: unknown) => { db.created.push(args) }),
    },
    conversation: { findUnique: vi.fn(async () => ({ id: 'conv-1', home: db.home, projectId: 'storefront', openedById: 'sam' })) },
    user: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id, deactivatedAt: null })) },
    project: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id, personalOwnerId: null, personalSpace: false })) },
  },
}))
vi.mock('../members/reading', async importOriginal => ({
  ...(await importOriginal<typeof import('../members/reading')>()),
  othersRead: async () => true,
  placesUsedIn: async () => ({ places: new Set(['project:storefront', 'project:payments', 'person:mia']), channels: new Map() }),
}))
vi.mock('../members/standing', () => ({ stillInConversation: async () => true, NO_LONGER_IN_IT: "you're no longer in this conversation" }))
vi.mock('../../projects/membership', async importOriginal => ({
  ...(await importOriginal<typeof import('../../projects/membership')>()),
  projectStanding: vi.fn(async (projectId: string, userId: string) => standing.of.get(`${projectId}:${userId}`) ?? 'none'),
  isProjectVisibleTo: vi.fn(async () => true),
}))
vi.mock('../readingRule', () => ({
  requireConversationSpeaker: vi.fn(async () => ({ id: 'conv-1', home: 'PROJECT', projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'kernel' })),
  requireConversationReader: vi.fn(),
}))

import { placesAlreadyUsed, placesAlreadyUsedBy, placesBesidesOwn, type PlacesUsedDeps } from '../placesUsed'
import { addedPlaces } from '../places'
import { PLACES_ARE_ASKED_FOR, addConversationPlace, removeConversationPlace } from '../placesOperations'
import { admitToBoundary } from '../work/boundaries'

const at = new Date('2026-11-01T00:00:00Z')
const row = (id: string, projectId: string) => ({ id, placeKind: 'PROJECT', projectId, userId: null, addedById: 'sam', addedAt: at })

beforeEach(() => {
  db.rows = [row('r1', 'payments'), row('r2', 'lab')]
  db.deleted = []
  db.created = []
  db.home = 'PROJECT'
  standing.of = new Map([['storefront:sam', 'works'], ['payments:sam', 'works'], ['lab:sam', 'works'], ['storefront:mia', 'works']])
})

describe('places already used: the rows a person added, carried forward with the places records came from', () => {
  const deps = (over: Partial<PlacesUsedDeps> = {}): PlacesUsedDeps => ({
    recorded: async () => ['project:storefront', 'person:mia'],
    added: async () => ['project:payments', 'project:lab', 'project:storefront'],
    mayOpen: async (person, place) => (place.type === 'user' ? place.id === person : standing.of.has(`${place.id}:${person}`)),
    ...over,
  })

  it('is every place the records, channels and added rows name, each once', async () => {
    expect(await placesAlreadyUsed('conv-1', deps())).toEqual(['person:mia', 'project:lab', 'project:payments', 'project:storefront'])
  })

  it('is, for one person, only what they can open now: never someone else\'s own space, never a project they are not in', async () => {
    expect(await placesAlreadyUsedBy('conv-1', 'sam', { type: 'project', id: 'storefront' }, deps())).toEqual([
      { type: 'project', id: 'lab' }, { type: 'project', id: 'payments' },
    ])
    expect(await placesAlreadyUsedBy('conv-1', 'mia', null, deps())).toEqual([{ type: 'user', id: 'mia' }, { type: 'project', id: 'storefront' }])
    expect(await placesAlreadyUsedBy('conv-1', 'leo', null, deps())).toEqual([])
  })

  it("reaches knowledge for the turn's person, not the opener: Mia's turn is given none of Sam's added places", async () => {
    const mias = await placesBesidesOwn({ conversationId: 'conv-1', home: 'PROJECT', actingUserId: 'mia' })
    expect(mias).toEqual([{ type: 'user', id: 'mia' }, { type: 'project', id: 'storefront' }])
    const sams = await placesBesidesOwn({ conversationId: 'conv-1', home: 'PROJECT', actingUserId: 'sam' })
    expect(sams.map(p => p.id).sort()).toEqual(['lab', 'payments', 'storefront'])
    expect(await placesBesidesOwn({ conversationId: 'conv-1', home: 'PROJECT', actingUserId: null })).toEqual([])
    expect(await placesBesidesOwn({ conversationId: 'conv-1', home: 'TASK', actingUserId: 'sam' })).toEqual([])
  })
})

describe('the deprecated rows are only read', () => {
  it('removes no row its opener lost, on a read', async () => {
    standing.of.delete('lab:sam')
    const kept = await addedPlaces({ id: 'conv-1', home: 'PROJECT', projectId: 'storefront', openedById: 'sam' })
    expect(kept.map(k => k.place.id)).toEqual(['payments'])
    expect(db.deleted).toEqual([])
  })

  it('refuses adding and removing a place, and writes nothing', async () => {
    const args = { conversationId: 'conv-1', place: { kind: 'project' as const, projectId: 'payments' } }
    await expect(addConversationPlace(args, { user: { id: 'sam' } })).rejects.toMatchObject({ statusCode: 409, message: PLACES_ARE_ASKED_FOR })
    await expect(removeConversationPlace(args, { user: { id: 'sam' } })).rejects.toMatchObject({ statusCode: 409, message: PLACES_ARE_ASKED_FOR })
    expect(db.created).toEqual([])
    expect(db.deleted).toEqual([])
  })

  it('still refuses a caller who is not signed in, and arguments that name nothing, before saying why', async () => {
    const args = { conversationId: 'conv-1', place: { kind: 'project' as const, projectId: 'payments' } }
    await expect(addConversationPlace(args, {})).rejects.toMatchObject({ statusCode: 401 })
    await expect(removeConversationPlace(args, { user: null })).rejects.toMatchObject({ statusCode: 401 })
    await expect(addConversationPlace({ conversationId: 'conv-1' } as never, { user: { id: 'sam' } })).rejects.toMatchObject({ statusCode: 400 })
  })
})

describe('work is admitted for the asker in any place they work in, with no list to hold it', () => {
  const payments = { key: 'PAY', type: 'project' as const, id: 'payments', name: 'Payments' }
  const storefront = { key: 'SHOP', type: 'project' as const, id: 'storefront', name: 'Storefront' }

  it("refuses Leo in Storefront, the home he cannot access, whatever the conversation holds", async () => {
    const admitted = await admitToBoundary({ personId: 'leo', agentId: 'kernel', boundary: storefront, tool: 'start_work', conversationId: 'conv-1' })
    expect(admitted).toEqual({ ok: false, reason: "you're not a member of Storefront" })
  })

  it('refuses Mia in Payments, which Sam once added: his row lends her nothing', async () => {
    const admitted = await admitToBoundary({ personId: 'mia', agentId: 'kernel', boundary: payments, tool: 'start_work', conversationId: 'conv-1' })
    expect(admitted).toEqual({ ok: false, reason: "you're not a member of Payments" })
  })

  it("keeps a task's conversation to its task's project, as before: it is left as it is", async () => {
    db.home = 'TASK'
    standing.of.set('billing:sam', 'works')
    const admitted = await admitToBoundary({ personId: 'sam', agentId: 'kernel', boundary: { ...payments, id: 'billing', name: 'Billing' }, tool: 'start_work', conversationId: 'conv-1' })
    expect(admitted).toEqual({ ok: false, reason: "Billing isn't in this conversation, so no work can start there" })
  })

  it('does not ask the conversation for its places at all', async () => {
    const { prisma } = await import('wasp/server')
    vi.mocked(prisma.conversationPlace.findMany).mockClear()
    // Sam's admission then stops at the agent's own checks (the agent is not mocked here), never at a missing row.
    standing.of.set('billing:sam', 'works')
    await admitToBoundary({ personId: 'sam', agentId: 'kernel', boundary: { ...payments, id: 'billing', name: 'Billing' }, tool: 'start_work', conversationId: 'conv-1' }).catch(() => null)
    expect(prisma.conversationPlace.findMany).not.toHaveBeenCalled()
  })
})
