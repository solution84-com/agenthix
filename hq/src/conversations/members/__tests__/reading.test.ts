/**
 * The one rule against records (adr-0206; collaboration security rule 2): a viewer's filter hides every record with
 * a place they cannot access now.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { state, prisma, HttpError } = vi.hoisted(() => {
  class HttpError extends Error {
    constructor(readonly statusCode: number, message?: string) { super(message) }
  }
  const state = {
    touched: 0,
    rows: { messages: [] as string[][], operations: [] as string[][], attachments: [] as string[], channels: [] as { id: string; place: string; conversationId: string }[] },
    standing: {} as Record<string, string[]>,
    members: [] as string[],
    admins: [] as string[],
    work: null as null | { authorisedById: string; sourcePlaces: string[]; channelId: string | null },
  }
  const many = <T>(rows: () => T[]) => ({ findMany: async () => { state.touched++; return rows() } })
  const prisma = {
    conversationMessage: many(() => state.rows.messages.map(sourcePlaces => ({ sourcePlaces }))),
    operation: { ...many(() => state.rows.operations.map(sourcePlaces => ({ sourcePlaces }))), findFirst: async () => { state.touched++; return state.work } },
    conversationSegment: many(() => []),
    conversationArtefact: many(() => []),
    conversationAttachment: many(() => state.rows.attachments.map(sourcePlace => ({ sourcePlace }))),
    comment: many(() => []),
    conversationChannel: {
      findMany: async () => { state.touched++; return state.rows.channels },
      findUnique: async ({ where }: { where: { id: string } }) => { state.touched++; return state.rows.channels.find(c => c.id === where.id) ?? null },
    },
    conversationMember: {
      findMany: async () => { state.touched++; return state.members.map(personId => ({ personId })) },
      findFirst: async ({ where }: { where: { personId: string; role?: string } }) => {
        state.touched++
        return (where.role === 'ADMIN' ? state.admins : state.members).includes(where.personId) ? { id: 'm' } : null
      },
    },
    project: { findMany: async () => [] },
  }
  return { state, prisma, HttpError }
})
vi.mock('wasp/server', () => ({ prisma, HttpError }))
vi.mock('../../../projects/membership', () => ({
  projectStanding: async (projectId: string, userId: string) => (state.standing[userId]?.includes(projectId) ? 'works' : 'none'),
  entitledProjectsFilter: () => ({}),
}))

import {
  WORK_IS_SOMEONE_ELSES, actsInHome, filterFrom, maySeeRecord, memberReadersOfPart, othersRead, requireConversationAdmin, requireOwnWork,
  routeInConversation, viewerFilter,
} from '../reading'

const STOREFRONT = 'project:storefront'
const PAYMENTS = 'project:payments'

beforeEach(() => {
  state.touched = 0
  state.rows = { messages: [], operations: [], attachments: [], channels: [] }
  state.standing = {}
  state.members = []
  state.admins = []
  state.work = null
})

describe('what one viewer may see @SC-2281', () => {
  beforeEach(() => {
    state.standing = { sam: ['storefront', 'payments'], mia: ['storefront'] }
    state.rows.messages = [[], [STOREFRONT], [PAYMENTS], [STOREFRONT, PAYMENTS]]
    state.rows.channels = [{ id: 'ch-pay', place: PAYMENTS, conversationId: 'c1' }]
  })

  it('hides every record with a source place the viewer cannot access now', async () => {
    const mia = await viewerFilter('c1', 'mia')
    expect(mia.hiddenPlaces).toEqual([PAYMENTS])
    expect(mia.sees({ sourcePlaces: [] })).toBe(true)
    expect(mia.sees({ sourcePlaces: [STOREFRONT] })).toBe(true)
    expect(mia.sees({ sourcePlaces: [PAYMENTS] })).toBe(false)
    expect(mia.sees({ sourcePlaces: [STOREFRONT, PAYMENTS] })).toBe(false)
    expect(mia.sees({ sourcePlace: PAYMENTS })).toBe(false)
  })

  it('shows the same records to someone who can access every place', async () => {
    const sam = await viewerFilter('c1', 'sam')
    expect(sam.hiddenPlaces).toEqual([])
    expect(sam.sees({ sourcePlaces: [STOREFRONT, PAYMENTS], channelId: 'ch-pay' })).toBe(true)
  })

  it("hides a record of a channel whose place the viewer cannot access, whatever the record's own places", async () => {
    const mia = await viewerFilter('c1', 'mia')
    expect(mia.sees({ sourcePlaces: [], channelId: 'ch-pay' })).toBe(false)
    expect(mia.where()).toEqual({ AND: [{ NOT: { sourcePlaces: { hasSome: [PAYMENTS] } } }, { OR: [{ channelId: null }, { channelId: { notIn: ['ch-pay'] } }] }] })
    expect(mia.whereOnePlace()).toEqual({ AND: [{ OR: [{ sourcePlace: null }, { sourcePlace: { notIn: [PAYMENTS] } }] }] })
  })

  it('hides a record under a place or a channel the filter did not know when it was made', async () => {
    const sam = await viewerFilter('c1', 'sam')
    expect(sam.sees({ sourcePlaces: ['project:opened-since'] })).toBe(false)
    expect(sam.sees({ sourcePlaces: [], channelId: 'a-channel-opened-since' })).toBe(false)
  })

  it('follows access as it is now: losing a place hides its records at the next read', async () => {
    expect((await viewerFilter('c1', 'sam')).sees({ sourcePlaces: [PAYMENTS] })).toBe(true)
    state.standing.sam = ['storefront']
    expect((await viewerFilter('c1', 'sam')).sees({ sourcePlaces: [PAYMENTS] })).toBe(false)
    await expect(maySeeRecord('c1', { sourcePlaces: [PAYMENTS] }, 'sam')).resolves.toBe(false)
  })

  it("never shows someone else's own space, and always a person their own", async () => {
    await expect(maySeeRecord('c1', { sourcePlaces: ['person:sam'] }, 'mia')).resolves.toBe(false)
    await expect(maySeeRecord('c1', { sourcePlaces: ['person:sam'] }, 'sam')).resolves.toBe(true)
  })

  it("treats a channel of another conversation as one nobody reads", async () => {
    state.rows.channels = [{ id: 'ch-other', place: STOREFRONT, conversationId: 'c2' }]
    await expect(maySeeRecord('c1', { sourcePlaces: [], channelId: 'ch-other' }, 'sam')).resolves.toBe(false)
    await expect(maySeeRecord('c1', { sourcePlaces: [], channelId: 'gone' }, 'sam')).resolves.toBe(false)
  })

  it('gives a filter over no conversations that hides anything sourced from a place', async () => {
    expect((await viewerFilter([], 'sam')).sees({ sourcePlaces: [STOREFRONT] })).toBe(false)
  })
})

describe('who reads a part, and where a record goes', () => {
  beforeEach(() => {
    state.members = ['sam', 'mia']
    state.standing = { sam: ['storefront', 'payments'], mia: ['storefront'] }
    state.rows.channels = [{ id: 'ch-pay', place: PAYMENTS, conversationId: 'c1' }]
  })

  it('is the members for the main conversation, and those with the place for its channel', async () => {
    await expect(memberReadersOfPart('c1', null)).resolves.toEqual(['sam', 'mia'])
    await expect(memberReadersOfPart('c1', 'ch-pay')).resolves.toEqual(['sam'])
  })

  it("is nobody for a channel that is not this conversation's", async () => {
    await expect(memberReadersOfPart('c2', 'ch-pay')).resolves.toEqual([])
  })

  it('routes by what every member can access now', async () => {
    await expect(routeInConversation('c1', [STOREFRONT])).resolves.toEqual({ part: 'main' })
    await expect(routeInConversation('c1', [PAYMENTS])).resolves.toEqual({ part: 'channel', places: [PAYMENTS] })
  })
})

describe('the filter over known facts', () => {
  it('narrows nothing when the viewer can access every place used', () => {
    const all = filterFrom(new Set([STOREFRONT]), new Set([STOREFRONT]), new Map())
    expect(all.where()).toEqual({})
    expect(all.whereOnePlace()).toEqual({})
  })
})

describe('what only some members may do', () => {
  const inProject = { id: 'c1', home: 'PROJECT' }

  it("leaves a task's conversation to its project's rules", async () => {
    await expect(requireConversationAdmin({ id: 'c1', home: 'TASK' }, 'mia')).resolves.toBeUndefined()
    await expect(requireOwnWork({ id: 'c1', home: 'TASK' }, 'op1', 'mia')).resolves.toBeUndefined()
  })

  it('lets only an admin of the conversation do what an admin does', async () => {
    state.members = ['sam', 'mia']
    state.admins = ['sam']
    await expect(requireConversationAdmin(inProject, 'sam')).resolves.toBeUndefined()
    await expect(requireConversationAdmin(inProject, 'mia')).rejects.toMatchObject({ statusCode: 403 })
    await expect(requireConversationAdmin(inProject, 'a-project-admin')).rejects.toMatchObject({ statusCode: 403 })
  })

  it("lets only the person work is for answer its requests or stop it", async () => {
    state.standing = { sam: ['storefront'], mia: ['storefront'] }
    state.work = { authorisedById: 'sam', sourcePlaces: [STOREFRONT], channelId: null }
    await expect(requireOwnWork(inProject, 'op1', 'sam')).resolves.toBeUndefined()
    await expect(requireOwnWork(inProject, 'op1', 'mia')).rejects.toMatchObject({ statusCode: 403, message: WORK_IS_SOMEONE_ELSES })
  })

  it('answers work a member may not see, or that is not there, as work that is not in the conversation', async () => {
    state.standing = { sam: ['payments'], mia: [] }
    state.work = { authorisedById: 'sam', sourcePlaces: [PAYMENTS], channelId: null }
    await expect(requireOwnWork(inProject, 'op1', 'mia')).rejects.toMatchObject({ statusCode: 404 })
    state.work = null
    await expect(requireOwnWork(inProject, 'gone', 'sam')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('says others read a conversation only once more than one person is in it', async () => {
    state.members = ['sam']
    await expect(othersRead('c1')).resolves.toBe(false)
    state.members = ['sam', 'mia']
    await expect(othersRead('c1')).resolves.toBe(true)
  })

  it("gives the home's own authority only to its space's person, or to someone who stands in its project", async () => {
    const samsSpace = { home: 'PERSON', projectId: null, openedById: 'sam' }
    const storefront = { home: 'PROJECT', projectId: 'storefront', openedById: 'sam' }
    state.standing = { sam: ['storefront'], mia: ['storefront'] }
    await expect(actsInHome(samsSpace, 'sam')).resolves.toBe(true)
    await expect(actsInHome(samsSpace, 'mia')).resolves.toBe(false)
    await expect(actsInHome(storefront, 'mia')).resolves.toBe(true)
    await expect(actsInHome(storefront, 'leo')).resolves.toBe(false)
    await expect(actsInHome({ home: 'TASK', projectId: 'storefront', openedById: 'sam' }, 'leo')).resolves.toBe(true)
  })
})
