/**
 * Where a person's message may go, and what the *To:* choice offers (the unit's collaboration spec, section 5): the
 * main conversation, a place's channel they can read, their own Private channel. A part they cannot read is refused
 * exactly as one that is not there, so a refusal tells nothing of what exists.
 *
 * Sam and Mia are in a Storefront conversation with channels for Payments (only Sam can access it) and Design (both
 * can), and Sam's Private channel. Lab's channel belongs to another conversation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  people: ['sam', 'mia'],
  channels: [] as Array<{ id: string; conversationId: string; place: string; openedAt: Date }>,
  access: { sam: ['project:storefront', 'project:payments', 'project:design'], mia: ['project:storefront', 'project:design'] } as Record<string, string[]>,
  opened: [] as string[],
  // Kernel leads; Scout and Ledger were added (Ledger is in neither project); Quill is not in the conversation.
  agentMembers: ['scout', 'ledger'],
  // The channels holding a message a person wrote or an agent answered in; hq's own lines (a newcomer's notice) are not.
  talkedIn: new Set<string>(),
}))

vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {
    conversationChannel: {
      findFirst: async ({ where }: { where: { id: string; conversationId: string } }) =>
        state.channels.find(c => c.id === where.id && c.conversationId === where.conversationId) ?? null,
      findUnique: async ({ where }: { where: { conversationId_place: { conversationId: string; place: string } } }) =>
        state.channels.find(c => c.conversationId === where.conversationId_place.conversationId && c.place === where.conversationId_place.place) ?? null,
      findMany: async ({ where }: { where: { conversationId: string } }) => state.channels.filter(c => c.conversationId === where.conversationId),
      upsert: async ({ create }: { create: { conversationId: string; place: string } }) => {
        const row = { id: `ch-${create.place}`, ...create, openedAt: new Date() }
        state.channels.push(row)
        state.opened.push(create.place)
        return { id: row.id }
      },
    },
    project: { findUnique: async ({ where }: { where: { id: string } }) => ({ name: where.id[0]!.toUpperCase() + where.id.slice(1) }) },
    conversationMember: { findMany: async () => state.agentMembers.map(agentId => ({ agentId })) },
    conversation: { findUnique: async () => ({ agentId: 'kernel' }) },
    conversationMessage: {
      findFirst: async ({ where }: { where: { channelId: string; role: { in: string[] } } }) =>
        where.role.in.includes('PERSON') && where.role.in.includes('AGENT') && !where.role.in.includes('PLATFORM') && state.talkedIn.has(where.channelId) ? { id: 'm' } : null,
    },
  },
}))
vi.mock('../members/placeAccess', () => ({
  canAccessPlace: async (place: string, userId: string) => place === `person:${userId}` || (state.access[userId] ?? []).includes(place),
}))
vi.mock('../members/reading', () => ({
  isPersonIn: async (_c: string, userId: string) => state.people.includes(userId),
  peopleIn: async () => state.people,
  memberReadersOfPart: async (_c: string, channelId: string) => {
    const place = state.channels.find(c => c.id === channelId)!.place
    return state.people.filter(p => (state.access[p] ?? []).includes(place))
  },
}))
vi.mock('../readingRule', () => ({ requireConversationReader: async () => REF }))

import { MAIN_PART, PART_NOT_FOUND, getConversationParts, sendPartOf } from '../parts'

const REF = { id: 'conv', home: 'PROJECT' as const, projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'kernel' }

beforeEach(() => {
  state.people = ['sam', 'mia']
  state.opened = []
  state.talkedIn = new Set(['sam-own'])
  const at = new Date()
  state.channels = [
    { id: 'payments', conversationId: 'conv', place: 'project:payments', openedAt: at },
    { id: 'design', conversationId: 'conv', place: 'project:design', openedAt: at },
    { id: 'sam-own', conversationId: 'conv', place: 'person:sam', openedAt: at },
    { id: 'lab', conversationId: 'other', place: 'project:design', openedAt: at },
  ]
})

const refusal = (p: Promise<unknown>) => p.then(() => 'sent', (e: { statusCode: number; message: string }) => [e.statusCode, e.message])

describe('where a message may go', () => {
  it('goes to the main conversation when it says nothing, or says main', async () => {
    await expect(sendPartOf(REF, undefined, 'mia')).resolves.toEqual(MAIN_PART)
    await expect(sendPartOf(REF, { kind: 'main' }, 'mia')).resolves.toEqual(MAIN_PART)
  })

  it('goes to a place\'s channel the sender can access, with its place', async () => {
    await expect(sendPartOf(REF, { kind: 'place', channelId: 'design' }, 'mia')).resolves.toEqual({ channelId: 'design', place: 'project:design' })
  })

  it('refuses a channel the sender cannot read, another conversation\'s, someone\'s Private channel and one that is not there, all alike', async () => {
    const answers = await Promise.all([
      refusal(sendPartOf(REF, { kind: 'place', channelId: 'payments' }, 'mia')),
      refusal(sendPartOf(REF, { kind: 'place', channelId: 'lab' }, 'mia')),
      refusal(sendPartOf(REF, { kind: 'place', channelId: 'sam-own' }, 'mia')),
      refusal(sendPartOf(REF, { kind: 'place', channelId: 'no-such-channel' }, 'mia')),
    ])
    for (const answer of answers) expect(answer).toEqual([404, PART_NOT_FOUND])
    expect(state.opened).toEqual([])
  })

  it('refuses someone who is not a member, and any part of a task\'s conversation', async () => {
    await expect(refusal(sendPartOf(REF, { kind: 'place', channelId: 'design' }, 'leo'))).resolves.toEqual([404, PART_NOT_FOUND])
    await expect(refusal(sendPartOf({ ...REF, home: 'TASK' }, { kind: 'private' }, 'sam'))).resolves.toEqual([404, PART_NOT_FOUND])
  })

  it('writes to the sender\'s own Private channel, opening it the first time', async () => {
    await expect(sendPartOf(REF, { kind: 'private' }, 'sam')).resolves.toEqual({ channelId: 'sam-own', place: 'person:sam' })
    await expect(sendPartOf(REF, { kind: 'private' }, 'mia')).resolves.toEqual({ channelId: 'ch-person:mia', place: 'person:mia' })
    expect(state.opened).toEqual(['person:mia'])
  })

  it('goes to the sender\'s own Private channel named by its id, as a message in it names it', async () => {
    await expect(sendPartOf(REF, { kind: 'place', channelId: 'sam-own' }, 'sam')).resolves.toEqual({ channelId: 'sam-own', place: 'person:sam' })
  })

  it('opens no Private channel in a conversation only one person reads', async () => {
    state.people = ['mia']
    await expect(refusal(sendPartOf(REF, { kind: 'private' }, 'mia'))).resolves.toEqual([404, PART_NOT_FOUND])
    expect(state.opened).toEqual([])
  })

  it('refuses a part that is not one with 400', async () => {
    await expect(refusal(sendPartOf(REF, { kind: 'place' }, 'mia')).then(a => (a as unknown[])[0])).resolves.toBe(400)
    await expect(refusal(sendPartOf(REF, 'design', 'mia')).then(a => (a as unknown[])[0])).resolves.toBe(400)
  })
})

describe('what the To: choice offers', () => {
  const ctx = (id: string) => ({ user: { id } })

  it('offers Mia the main conversation, the Design channel and Only you: never Payments, nor Sam\'s Private channel', async () => {
    await expect(getConversationParts({ conversationId: 'conv' }, ctx('mia'))).resolves.toEqual({
      parts: [
        { kind: 'main' },
        { kind: 'place', channelId: 'design', place: 'project:design', name: 'Design', people: ['sam', 'mia'], agents: ['kernel', 'ledger', 'scout'] },
        { kind: 'private', channelId: null },
      ],
      choose: true,
    })
  })

  it('offers Sam every channel he reads, by name, and his own Private channel', async () => {
    const { parts } = await getConversationParts({ conversationId: 'conv' }, ctx('sam'))
    expect(parts.map(p => (p.kind === 'place' ? p.name : p.kind))).toEqual(['main', 'Design', 'Payments', 'private'])
    expect(parts.at(-1)).toEqual({ kind: 'private', channelId: 'sam-own' })
  })

  it('names every agent of the conversation as a reader of each part, whatever its projects, and no agent outside it', async () => {
    const { parts } = await getConversationParts({ conversationId: 'conv' }, ctx('sam'))
    const agents = Object.fromEntries(parts.flatMap(p => (p.kind === 'place' ? [[p.name, p.agents]] : [])))
    // Any of them answering in a channel is given its records: the label never names fewer than can read it.
    expect(agents).toEqual({ Design: ['kernel', 'ledger', 'scout'], Payments: ['kernel', 'ledger', 'scout'] })
  })

  it('offers no choice to someone who reads only the main conversation', async () => {
    state.channels = state.channels.filter(c => c.id === 'payments')
    await expect(getConversationParts({ conversationId: 'conv' }, ctx('mia'))).resolves.toEqual({ parts: [{ kind: 'main' }], choose: false })
  })

  it('offers no choice to someone who reads only the main conversation though hq opened their own channel for its lines (added back: the newcomer\'s notice)', async () => {
    state.channels = state.channels.filter(c => c.id === 'payments')
    state.channels.push({ id: 'mia-own', conversationId: 'conv', place: 'person:mia', openedAt: new Date() })
    // Her own channel is still a part of her timeline, so a block in it (a memory note) keeps its Only you mark.
    await expect(getConversationParts({ conversationId: 'conv' }, ctx('mia'))).resolves.toEqual({ parts: [{ kind: 'main' }, { kind: 'private', channelId: 'mia-own' }], choose: false })
  })

  it('keeps Only you for someone who reads only the main conversation once they have talked in their own channel', async () => {
    state.channels = state.channels.filter(c => c.id === 'payments')
    state.channels.push({ id: 'mia-own', conversationId: 'conv', place: 'person:mia', openedAt: new Date() })
    state.talkedIn.add('mia-own')
    await expect(getConversationParts({ conversationId: 'conv' }, ctx('mia'))).resolves.toEqual({ parts: [{ kind: 'main' }, { kind: 'private', channelId: 'mia-own' }], choose: true })
  })
})
