/**
 * Where a message is written and what it is labelled with (adr-0206; the unit's collaboration spec, sections 4 and
 * 5; security rules 3 and 16): hq decides both, from what it knows, when the message is stored. Sam and Mia are in a
 * Storefront conversation with Kernel; only Sam can access Payments.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {},
}))
vi.mock('../../sealing', () => ({ sealJson: (v: unknown) => JSON.stringify(v), openJson: (v: string) => JSON.parse(v) }))

import { PAYMENTS, STOREFRONT, texts, world } from './placementWorld'

describe('what a message is labelled with @SC-2279', () => {
  it('a person\'s own words in the main conversation carry no place', async () => {
    const w = world()
    await w.write({ role: 'PERSON', authorId: 'sam', body: { text: 'check Payments refunds' } })
    expect(w.messages[0]).toMatchObject({ channelId: null, sourcePlaces: [], seq: 1 })
  })

  it('a reply carries exactly what hq says it drew on: nothing after plain talk, a place after that place\'s result', async () => {
    const w = world()
    await w.write({ alsoFrom: [], onlyFrom: true })
    await w.write({ alsoFrom: [STOREFRONT], onlyFrom: true })
    expect(w.messages.map(m => m.sourcePlaces)).toEqual([[], [STOREFRONT]])
    expect(w.messages.every(m => m.channelId === null)).toBe(true)
  })

  it('a writer that does not say its places are all of them keeps the home, whatever it adds', async () => {
    const w = world()
    await w.write({ role: 'PLATFORM', kind: 'NOTICE', body: { text: 'a notice' } })
    // An action line always names the places its call read; that is not a statement that it read nothing else.
    await w.write({ kind: 'ACTION', alsoFrom: [] })
    expect(w.messages.map(m => m.sourcePlaces)).toEqual([[STOREFRONT], [STOREFRONT]])
  })

})

describe('rule 3: hq routes', () => {
  it('a result of work in Payments lands in the Payments channel, opened then, numbered on its own; the main conversation gets the one line', async () => {
    const w = world()
    await w.write({ role: 'PERSON', authorId: 'sam', turnId: 'turn-1', body: { text: 'check Payments refunds' } })
    w.operations['op-1'] = { sourcePlaces: [PAYMENTS], turnId: 'turn-1', channelId: null }
    const written = await w.write({ role: 'PLATFORM', kind: 'RESULT', operationId: 'op-1', body: { title: 'Refunds', summary: 'Refund 4411 was paid twice' } as never })

    const card = w.messages.find(m => m.kind === 'RESULT')!
    expect(card).toMatchObject({ channelId: `ch-${PAYMENTS}`, sourcePlaces: [PAYMENTS], seq: 1 })
    expect(w.channels).toEqual([{ id: `ch-${PAYMENTS}`, place: PAYMENTS, lastSeq: 1 }])
    const line = w.messages.find(m => m.kind === 'NOTICE')!
    expect(line).toMatchObject({ channelId: null, sourcePlaces: [], seq: 2, role: 'PLATFORM' })
    expect(texts([line])).toEqual(['Kernel answered in Payments. Only people who can access Payments see it.'])
    expect(line.body).not.toContain('4411')
    // The project as data, for a screen to hide the line from someone who reads Payments' part (answeredIn.ts).
    expect(JSON.parse(line.body).answeredInProject).toBe('payments')
    expect(written.line?.id).toBe(line.id)
  })

  it('a card follows its operation into the channel hq put the operation in', async () => {
    const w = world()
    await w.write({ alsoFrom: [PAYMENTS] })
    const channelId = w.channels[0]!.id
    w.operations['op-2'] = { sourcePlaces: [PAYMENTS], turnId: null, channelId }
    await w.write({ kind: 'OPERATION_STARTED', operationId: 'op-2', body: { title: 'Refunds' } as never })
    expect(w.messages[w.messages.length - 1]).toMatchObject({ channelId, sourcePlaces: [PAYMENTS] })
  })

  it('a reply that carries Payments is moved out of the main conversation, with the line in its place', async () => {
    const w = world()
    await w.write({ role: 'PERSON', authorId: 'sam', turnId: 'turn-1', body: { text: 'check Payments refunds' } })
    const written = await w.write({ turnId: 'turn-1', alsoFrom: [PAYMENTS], onlyFrom: true, agentId: 'kernel', body: { text: 'Refund 4411 was paid twice' } })
    expect(w.messages[1]).toMatchObject({ channelId: `ch-${PAYMENTS}`, sourcePlaces: [PAYMENTS] })
    expect(written.line).toBeDefined()
    expect(texts(w.messages.filter(m => m.channelId === null))).toEqual(['check Payments refunds', 'Kernel answered in Payments. Only people who can access Payments see it.'])
  })

  it('work in someone\'s own space is answered privately: the others read only that it was', async () => {
    const w = world()
    await w.write({ role: 'PERSON', authorId: 'mia', turnId: 'turn-1', body: { text: 'what did I ask last week?' } })
    await w.write({ turnId: 'turn-1', alsoFrom: ['person:mia'] })
    const line = w.messages.find(m => m.channelId === null && m.role === 'PLATFORM')!
    // The person is named by the screen, from the id: no stored text keeps a name past its person's erasure.
    expect(JSON.parse(line.body)).toEqual({ text: 'Kernel answered privately.', answeredPrivatelyFor: 'mia' })
  })

  it('an answer to what was sent to a channel leaves no line: nothing of it shows to anyone else', async () => {
    const w = world()
    await w.write({ alsoFrom: [PAYMENTS] })
    const channelId = w.channels[0]!.id
    const before = w.messages.length
    await w.write({ role: 'PERSON', authorId: 'sam', turnId: 'turn-5', channelId, body: { text: 'and last month?' } })
    await w.write({ channelId, turnId: 'turn-5', alsoFrom: [], onlyFrom: true })
    w.operations['op-3'] = { sourcePlaces: [PAYMENTS], turnId: 'turn-5', channelId }
    await w.write({ role: 'PLATFORM', kind: 'RESULT', operationId: 'op-3', body: { title: 'r', summary: 's' } as never })
    const added = w.messages.slice(before)
    expect(added.every(m => m.channelId === channelId)).toBe(true)
    expect(added.map(m => m.sourcePlaces)).toEqual([[PAYMENTS], [PAYMENTS], [PAYMENTS]])
  })

  it('whatever a channel\'s turn writes, through any writer, stays in that channel', async () => {
    const w = world()
    await w.write({ alsoFrom: [PAYMENTS], onlyFrom: true })
    const channelId = w.channels[0]!.id
    await w.write({ role: 'PERSON', authorId: 'sam', turnId: 'turn-7', channelId, body: { text: 'make a task for it' } })
    // An action line names no channel: its writer knows only the turn.
    await w.write({ kind: 'ACTION', turnId: 'turn-7', alsoFrom: [STOREFRONT], body: { text: 'Kernel created QR-12' } })
    const line = w.messages[w.messages.length - 1]!
    expect(line).toMatchObject({ channelId, sourcePlaces: [PAYMENTS, STOREFRONT].sort() })
    // The same line from a main-conversation turn stays in the main conversation.
    await w.write({ role: 'PERSON', authorId: 'sam', turnId: 'turn-8', body: { text: 'make a task' } })
    await w.write({ kind: 'ACTION', turnId: 'turn-8', alsoFrom: [STOREFRONT], body: { text: 'Kernel created QR-13' } })
    expect(w.messages[w.messages.length - 1]!.channelId).toBeNull()
  })

  it('a message in a channel does not move the conversation in anyone\'s inbox; the line in the main conversation does', async () => {
    const w = world()
    await w.write({ role: 'PERSON', authorId: 'sam', turnId: 'turn-1', body: { text: 'check Payments refunds' } })
    expect(w.moved).toHaveLength(1)
    // Work starts in Payments: a card only its readers see. Mia's row must not move for it.
    w.operations['op-1'] = { sourcePlaces: [PAYMENTS], turnId: 'turn-1', channelId: null }
    await w.write({ kind: 'OPERATION_STARTED', operationId: 'op-1', body: { title: 'Refunds' } as never })
    expect(w.moved).toHaveLength(1)
    // The result lands in the channel, and hq's line in the main conversation: that line is what moves the row.
    await w.write({ role: 'PLATFORM', kind: 'RESULT', operationId: 'op-1', body: { title: 'Refunds', summary: 's' } as never })
    expect(w.moved).toHaveLength(2)
  })

  it('never routes from a channel into the main conversation, and refuses a channel of another conversation', async () => {
    const w = world({ sam: ['storefront', 'payments'] })
    w.channels.push({ id: 'ch-old', place: PAYMENTS, lastSeq: 4 })
    // Everyone left can access Payments now; what is written in its channel still stays there.
    await w.write({ channelId: 'ch-old', alsoFrom: [] })
    expect(w.messages[0]).toMatchObject({ channelId: 'ch-old', seq: 5, sourcePlaces: [PAYMENTS] })
    await expect(w.write({ channelId: 'ch-elsewhere' })).rejects.toMatchObject({ statusCode: 404 })
  })

  it('refuses a card whose operation is gone rather than write it under another label', async () => {
    const w = world()
    await expect(w.write({ kind: 'RESULT', operationId: 'op-gone' })).rejects.toMatchObject({ statusCode: 404 })
    expect(w.messages).toEqual([])
  })

  it('with everyone able to access the place, nothing is opened and nothing is said', async () => {
    const w = world({ sam: ['storefront', 'payments'], mia: ['storefront', 'payments'] })
    const written = await w.write({ alsoFrom: [PAYMENTS] })
    expect(w.messages).toHaveLength(1)
    expect(w.messages[0]!.channelId).toBeNull()
    expect(w.channels).toEqual([])
    expect(written.line).toBeUndefined()
  })
})

describe('rule 3 for work: an operation is routed when its row is made', () => {
  function db(members: Record<string, string[]>, turnChannel: { id: string; place: string } | null = null) {
    const created: Array<{ sourcePlaces: string[]; channelId: string | null }> = []
    const opened: string[] = []
    const client = {
      conversation: {
        findUniqueOrThrow: async () => ({ home: 'PROJECT', projectId: 'storefront', openedById: 'sam' }),
        findUnique: async () => ({ home: 'PROJECT' }),
      },
      conversationMember: { findMany: async () => Object.keys(members).map(personId => ({ personId })) },
      project: {
        findMany: async ({ where }: { where: { AND: [{ id: { in: string[] } }, { OR: [{ members: { some: { userId: string } } }, unknown] }] } }) =>
          where.AND[0].id.in.filter(id => (members[where.AND[1].OR[0].members.some.userId] ?? []).includes(id)).map(id => ({ id })),
      },
      conversationMessage: { findFirst: async () => (turnChannel ? { channelId: turnChannel.id } : null) },
      conversationChannel: {
        findUnique: async () => turnChannel,
        upsert: async ({ where }: { where: { conversationId_place: { place: string } } }) => { opened.push(where.conversationId_place.place); return { id: `ch-${where.conversationId_place.place}` } },
      },
      operation: { create: async ({ data }: { data: { sourcePlaces: string[]; channelId: string | null } }) => { created.push(data); return data } },
    }
    return { client: client as never, created, opened }
  }
  const row = (boundaryId: string | null, turnId: string | null = 'turn-1') => ({
    conversationId: 'conv', turnId, boundaryType: boundaryId ? 'project' : null, boundaryId, kind: 'WORKER', mode: 'BACKGROUND',
    toolName: 'start_work', idempotencyKey: 'k', state: 'QUEUED', title: 't', authorisedById: 'sam',
  }) as never
  const samAndMia = { sam: ['storefront', 'payments'], mia: ['storefront'] }

  it('work admitted in Payments goes to the Payments channel, by the place hq admitted it in', async () => {
    const { createOperation } = await import('../operations')
    const d = db(samAndMia)
    await createOperation(d.client, { data: row('payments') })
    expect(d.created[0]).toMatchObject({ sourcePlaces: [PAYMENTS], channelId: `ch-${PAYMENTS}` })
    expect(d.opened).toEqual([PAYMENTS])
  })

  it('work in a place everyone can access, the home included, stays in the main conversation', async () => {
    const { createOperation } = await import('../operations')
    const d = db(samAndMia)
    await createOperation(d.client, { data: row('storefront') })
    await createOperation(d.client, { data: row(null) })
    expect(d.created.map(c => c.channelId)).toEqual([null, null])
    expect(d.opened).toEqual([])
  })

  it('work a channel\'s turn starts stays in that channel and carries its place, wherever it runs', async () => {
    const { createOperation } = await import('../operations')
    const d = db(samAndMia, { id: 'ch-pay', place: PAYMENTS })
    await createOperation(d.client, { data: row('storefront') })
    expect(d.created[0]).toMatchObject({ sourcePlaces: [PAYMENTS, STOREFRONT].sort(), channelId: 'ch-pay' })
  })

})
