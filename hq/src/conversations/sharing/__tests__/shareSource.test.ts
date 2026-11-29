/**
 * Who may share what, and what a Share carries (security rule 6), with the conversation's records in memory: Sam and
 * Mia in a Storefront conversation; only Sam can access Payments.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Rec = { id: string; conversationId: string; role: string; kind: string; body: string; sourcePlaces: string[]; channelId: string | null; withdrawn: boolean }
const records: Rec[] = []
const channels = [{ id: 'ch-pay', conversationId: 'conv', place: 'project:payments' }, { id: 'ch-sam', conversationId: 'conv', place: 'person:sam' }]
const access: Record<string, string[]> = { sam: ['project:payments', 'project:storefront', 'person:sam'], mia: ['project:storefront', 'person:mia'], leo: ['project:storefront', 'person:leo'] }
let people = ['sam', 'mia']

vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {
    conversationMessage: { findFirst: async ({ where }: { where: { id: string; conversationId: string } }) => records.find(r => r.id === where.id && r.conversationId === where.conversationId) ?? null },
    conversationChannel: { findFirst: async ({ where }: { where: { id: string } }) => channels.find(c => c.id === where.id) ?? null },
    project: { findUnique: async ({ where }: { where: { id: string } }) => ({ name: where.id === 'payments' ? 'Payments' : 'Storefront' }) },
  },
}))
vi.mock('../../sealing', () => ({ openJson: (v: string) => JSON.parse(v) }))
vi.mock('../../members/reading', () => ({
  isPersonIn: async (_c: string, userId: string) => people.includes(userId),
  peopleIn: async () => people,
  maySeeRecord: async (_c: string, r: { sourcePlaces: string[]; channelId: string | null }, userId: string) => {
    const channel = channels.find(c => c.id === r.channelId)
    return [...r.sourcePlaces, ...(channel ? [channel.place] : [])].every(p => access[userId]!.includes(p))
  },
}))
vi.mock('../../members/placeAccess', () => ({
  accessibleAmong: async (places: string[], userId: string) => new Set(places.filter(p => access[userId]!.includes(p))),
}))
vi.mock('../../../server/identity/people', () => ({
  peopleByIds: async (ids: string[]) => new Map(ids.map(id => [id, { name: id === 'mia' ? 'Mia' : 'Leo' }])),
}))

import { previewOf, shareSourceFor, wordsOf, SHARE_NOT_FOUND, NOT_A_MEMBER } from '../shareSource'

function add(rec: Partial<Omit<Rec, 'body'>> & { id: string; body: unknown }): void {
  records.push({ conversationId: 'conv', role: 'AGENT', kind: 'TEXT', sourcePlaces: ['project:payments'], channelId: 'ch-pay', withdrawn: false, ...rec, body: JSON.stringify(rec.body) })
}

beforeEach(() => {
  records.length = 0
  people = ['sam', 'mia']
  add({ id: 'answer', body: { text: 'Refund 4411', skill: { id: 's' }, commentCopies: [{ text: 'quoted file' }], attachments: [{ id: 'a1' }, { id: 'a2' }] } })
})

describe('what a Share may copy, and who may copy it @SC-2283', () => {
  it('copies the words alone, names where they came from, and counts the files it leaves behind', async () => {
    const source = await shareSourceFor('conv', 'answer', 'sam')
    expect(source).toMatchObject({ text: 'Refund 4411', from: { kind: 'project', name: 'Payments' }, filesLeftOut: 2 })
    const preview = await previewOf(source, 'sam')
    expect(preview.cannotAccess).toEqual([{ personId: 'mia', name: 'Mia' }])
    expect(JSON.stringify(preview)).not.toMatch(/quoted file|"s"|a1/)
  })

  it('a preview\'s key changes when someone who cannot access the source joins', async () => {
    const before = await previewOf(await shareSourceFor('conv', 'answer', 'sam'), 'sam')
    people = ['sam', 'mia', 'leo']
    const after = await previewOf(await shareSourceFor('conv', 'answer', 'sam'), 'sam')
    expect(after.previewKey).not.toBe(before.previewKey)
  })

  it('refuses, as not found, a message the sharer cannot read', async () => {
    await expect(shareSourceFor('conv', 'answer', 'mia')).rejects.toMatchObject({ statusCode: 404, message: SHARE_NOT_FOUND })
  })

  it('refuses a message that also carries a place the sharer cannot access, though they read its channel', async () => {
    add({ id: 'two-places', sourcePlaces: ['project:payments', 'project:lab'], body: { text: 'x' } })
    await expect(shareSourceFor('conv', 'two-places', 'sam')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('refuses someone not in the conversation before reading anything', async () => {
    await expect(shareSourceFor('conv', 'answer', 'leo')).rejects.toMatchObject({ statusCode: 403, message: NOT_A_MEMBER })
  })

  it('refuses a message of the main conversation, of another conversation, withdrawn, or one of hq\'s own lines', async () => {
    add({ id: 'main', channelId: null, sourcePlaces: [], body: { text: 'hi' } })
    add({ id: 'elsewhere', conversationId: 'other', body: { text: 'hi' } })
    add({ id: 'withdrawn', withdrawn: true, body: { text: 'hi' } })
    add({ id: 'notice', role: 'PLATFORM', kind: 'NOTICE', body: { text: 'hi' } })
    for (const id of ['main', 'elsewhere', 'withdrawn', 'notice', 'missing']) {
      await expect(shareSourceFor('conv', id, 'sam')).rejects.toMatchObject({ statusCode: 404 })
    }
  })

  it('shares Sam\'s own Private channel as "own space"', async () => {
    add({ id: 'private', sourcePlaces: ['person:sam'], channelId: 'ch-sam', body: { text: 'just for me' } })
    expect((await shareSourceFor('conv', 'private', 'sam')).from).toEqual({ kind: 'own_space' })
  })

  it('a result card shares its title and summary; other kinds share nothing', () => {
    expect(wordsOf('RESULT', { title: 'Refunds', summary: 'One was paid twice', taskId: 't1' })).toBe('Refunds\n\nOne was paid twice')
    expect(wordsOf('ACTION', { text: 'x' })).toBeNull()
    expect(wordsOf('TEXT', { text: '  ' })).toBeNull()
  })
})
