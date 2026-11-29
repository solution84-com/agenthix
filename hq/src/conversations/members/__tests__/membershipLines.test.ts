/**
 * The lines hq writes when a conversation's people change (collaboration members): each change once, in the main
 * conversation, shown to everyone in it (no place), carrying ids and never a person's name; nothing for a change that
 * changed nothing. Against the real database the changes themselves: `members.integration.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { state, appended, sent } = vi.hoisted(() => ({
  state: { members: [] as Array<Record<string, unknown>>, home: 'PERSON', openedById: 'sam' },
  appended: [] as Array<Record<string, unknown>>,
  sent: [] as string[],
}))

vi.mock('wasp/server', () => {
  const tx = {
    $queryRaw: async () => [{ id: 'c1' }],
    conversation: {
      findUnique: async () => ({ id: 'c1', home: state.home, openedById: state.openedById, status: 'ACTIVE', members: state.members }),
      update: async () => ({}), updateMany: async () => ({ count: 1 }),
    },
    conversationMember: {
      create: async ({ data }: { data: Record<string, unknown> }) => { state.members.push({ id: `m${state.members.length + 9}`, role: 'MEMBER', joinedAt: new Date(), person: data.personId ? { deactivatedAt: null } : null, personId: null, agentId: null, ...data }) },
      update: async () => ({}), delete: async () => ({}),
    },
    // No conversation here is an agent conversation, to which nobody is added (agentConversations/).
    agentConversation: { findUnique: async () => null },
    user: { findUnique: async () => ({ deactivatedAt: null }) },
    agent: { findUnique: async () => ({ id: 'kernel', name: 'Kernel' }) },
  }
  class HttpError extends Error { constructor(readonly statusCode: number, message?: string) { super(message) } }
  return { prisma: { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) }, HttpError }
})
vi.mock('../../store/messages', () => ({
  appendMessageIn: async (_tx: unknown, input: Record<string, unknown>) => {
    appended.push(input)
    return { message: { id: `line${appended.length}` }, duplicate: false }
  },
}))
vi.mock('../../coordinator/events', () => ({ conversationEvents: { message: (_c: string, m: { id: string }) => { sent.push(m.id) } } }))

import { addAgent, addPerson, leave, removeMember, setRole } from '../membership'

const at = (m: number) => new Date(Date.UTC(2026, 10, 27, 9, m))
const person = (id: string, personId: string, role: 'ADMIN' | 'MEMBER', minute: number) => ({ id, personId, agentId: null, role, joinedAt: at(minute), person: { deactivatedAt: null } })
const lines = () => appended.map(a => (a.body as { membership: Record<string, unknown> }).membership)

beforeEach(() => {
  appended.length = 0
  sent.length = 0
  state.home = 'PERSON'
  state.openedById = 'sam'
  state.members = [person('m1', 'sam', 'ADMIN', 0), person('m2', 'mia', 'MEMBER', 1)]
})

describe('the lines a change of people writes @SC-2277 @SC-2282', () => {
  it('says who added whom, by id, shown to everyone in the conversation, and is sent once it has committed', async () => {
    await addPerson('c1', 'sam', 'leo')
    expect(lines()).toEqual([expect.objectContaining({ change: 'added', byUserId: 'sam', personId: 'leo' })])
    expect(appended[0]).toMatchObject({ role: 'PLATFORM', kind: 'NOTICE', alsoFrom: [], onlyFrom: true })
    expect(JSON.stringify(appended[0])).not.toMatch(/Leo|Sam/)
    expect(sent).toEqual(['line1'])
  })

  it('writes nothing for someone already in it', async () => {
    await addPerson('c1', 'sam', 'mia')
    await setRole('c1', 'sam', 'm1', 'ADMIN')
    expect(appended).toEqual([])
  })

  it('names an agent added or removed', async () => {
    await addAgent('c1', 'mia', 'kernel')
    expect(lines()).toEqual([expect.objectContaining({ change: 'added', byUserId: 'mia', agentId: 'kernel' })])
    expect((appended[0]!.body as { text: string }).text).toBe('Kernel was added to the conversation.')
    await removeMember('c1', 'sam', state.members.at(-1)!.id)
    expect(lines()[1]).toMatchObject({ change: 'removed', byUserId: 'sam', agentId: 'kernel' })
  })

  it('records making an admin and a member again, each time', async () => {
    await setRole('c1', 'sam', 'm2', 'ADMIN')
    state.members[1]!.role = 'ADMIN'
    await setRole('c1', 'sam', 'm2', 'MEMBER')
    state.members[1]!.role = 'MEMBER'
    await setRole('c1', 'sam', 'm2', 'ADMIN')
    expect(lines().map(l => l.change)).toEqual(['made_admin', 'made_member', 'made_admin'])
  })

  it('records a removal, then whoever hq made admin and where the home passed, with no one as their author', async () => {
    state.members = [person('m1', 'sam', 'ADMIN', 0), person('m2', 'mia', 'MEMBER', 1), person('m3', 'leo', 'ADMIN', 2)]
    await removeMember('c1', 'leo', 'm1')
    expect(lines()).toEqual([
      expect.objectContaining({ change: 'removed', byUserId: 'leo', personId: 'sam' }),
      expect.objectContaining({ change: 'home_passed', byUserId: null, personId: 'sam', toPersonId: 'leo' }),
    ])
  })

  it('records the last admin leaving and the longest-standing person made admin in the same step', async () => {
    await leave('c1', 'sam')
    expect(lines()).toEqual([
      expect.objectContaining({ change: 'left', byUserId: 'sam', personId: 'sam' }),
      expect.objectContaining({ change: 'made_admin', byUserId: null, personId: 'mia' }),
      expect.objectContaining({ change: 'home_passed', byUserId: null, toPersonId: 'mia' }),
    ])
  })

  it('writes nothing when the change is refused', async () => {
    await expect(removeMember('c1', 'mia', 'm1')).rejects.toMatchObject({ statusCode: 403 })
    expect(appended).toEqual([])
    expect(sent).toEqual([])
  })
})
