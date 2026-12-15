/**
 * Every content record carries its source places and channel, set by hq (adr-0206; the unit's collaboration
 * records), against the real test database: a person's own words carry no place, anything else in the main
 * conversation its home unless its writer says more, an operation the place it was admitted in and its cards the same;
 * each part is numbered on its own, so with only the main part the numbers are as they were.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createConversation, createProject, createUser, joinProjectAs } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { appendMessage } from '../messages'
import { createOperation } from '../operations'
import { sealText } from '../../sealing'

const says = (conversationId: string, text: string, extra: Record<string, unknown> = {}) =>
  appendMessage({ conversationId, role: 'PERSON', kind: 'TEXT', body: { text }, ...extra })

const labelOf = (id: string) => prisma.conversationMessage.findUniqueOrThrow({ where: { id }, select: { sourcePlaces: true, channelId: true, seq: true } })

async function operationIn(conversationId: string, boundary: { boundaryType: 'project' | 'user'; boundaryId: string } | null, authorisedById: string) {
  return createOperation(prisma, {
    data: {
      conversationId, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: `k-${Math.random()}`,
      state: 'RUNNING', title: sealText('Check refunds'), authorisedById, ...(boundary ?? {}),
    },
    select: { id: true, sourcePlaces: true, channelId: true },
  })
}

describe("a message's source places @SC-2279", () => {
  it("is nothing for a person's own words, and the home for what hq or an agent writes there unless it says more", async () => {
    const person = await createConversation()
    const project = await createProject()
    const inProject = await createConversation({ home: 'PROJECT', projectId: project.id })
    await joinProjectAs(project.id, inProject.openedById)

    const a = await says(person.id, 'hello')
    const b = await says(inProject.id, 'hello')
    const c = await appendMessage({ conversationId: inProject.id, role: 'PLATFORM', kind: 'NOTICE', body: { text: 'A notice' } })

    expect(await labelOf(a.message.id)).toEqual({ sourcePlaces: [], channelId: null, seq: 1 })
    expect(await labelOf(b.message.id)).toEqual({ sourcePlaces: [], channelId: null, seq: 1 })
    expect(await labelOf(c.message.id)).toEqual({ sourcePlaces: [`project:${project.id}`], channelId: null, seq: 2 })
  })

  it("of a card is its operation's admitted place, not the home", async () => {
    const conversation = await createConversation()
    const payments = await createProject()
    // Its one person can access Payments, so nothing is routed out of the main conversation.
    await joinProjectAs(payments.id, conversation.openedById)
    const op = await operationIn(conversation.id, { boundaryType: 'project', boundaryId: payments.id }, conversation.openedById)
    expect(op).toMatchObject({ sourcePlaces: [`project:${payments.id}`], channelId: null })

    const card = await appendMessage({
      conversationId: conversation.id, role: 'PLATFORM', kind: 'RESULT', operationId: op.id,
      body: { title: 'Check refunds', outcome: 'completed', summary: 'All fine' } as never,
    })
    expect((await labelOf(card.message.id)).sourcePlaces).toEqual([`project:${payments.id}`])
  })

  it("of an operation that names no boundary is the home's", async () => {
    const conversation = await createConversation()
    const op = await operationIn(conversation.id, null, conversation.openedById)
    expect(op.sourcePlaces).toEqual([`person:${conversation.openedById}`])
  })

  it("adds what hq found beyond the default, and refuses a card of another conversation's operation, or of one gone", async () => {
    const conversation = await createConversation()
    const other = await createConversation()
    const payments = await createProject()
    await joinProjectAs(payments.id, conversation.openedById)
    const elsewhere = await operationIn(other.id, { boundaryType: 'project', boundaryId: payments.id }, other.openedById)

    const reply = await appendMessage({
      conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', body: { text: 'From what I saw' },
      alsoFrom: [`project:${payments.id}`, 'not a place'],
    })
    const stray = (operationId: string) => appendMessage({ conversationId: conversation.id, role: 'PLATFORM', kind: 'NOTICE', body: { text: 'x' }, operationId })

    expect((await labelOf(reply.message.id)).sourcePlaces).toEqual(['not a place', `person:${conversation.openedById}`, `project:${payments.id}`])
    await expect(stray(elsewhere.id)).rejects.toMatchObject({ statusCode: 404 })
    await expect(stray('no-such-operation')).rejects.toMatchObject({ statusCode: 404 })
    expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id } })).toBe(1)
  })
})

describe('numbering each part on its own', () => {
  it('leaves the main conversation numbered 1, 2, 3 with no channel, as before', async () => {
    const conversation = await createConversation()
    const seqs: number[] = []
    for (const text of ['one', 'two', 'three']) seqs.push((await says(conversation.id, text)).message.seq)
    expect(seqs).toEqual([1, 2, 3])
    expect(await prisma.conversationChannel.count({ where: { conversationId: conversation.id } })).toBe(0)
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })).lastSeq).toBe(3)
  })

  it("counts a channel's messages on the channel's counter, labelled with its place, and the main's on its own", async () => {
    const conversation = await createConversation()
    const payments = await createProject()
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: `project:${payments.id}` } })

    await says(conversation.id, 'main one')
    const inChannel = await says(conversation.id, 'channel one', { channelId: channel.id })
    const main = await says(conversation.id, 'main two')

    expect(await labelOf(inChannel.message.id)).toEqual({ sourcePlaces: [`project:${payments.id}`], channelId: channel.id, seq: 1 })
    expect(main.message.seq).toBe(2)
    expect((await prisma.conversationChannel.findUniqueOrThrow({ where: { id: channel.id } })).lastSeq).toBe(1)
  })

  it("refuses another conversation's channel", async () => {
    const [a, b] = [await createConversation(), await createConversation()]
    const channel = await prisma.conversationChannel.create({ data: { conversationId: b.id, place: `person:${(await createUser()).id}` } })
    await expect(says(a.id, 'x', { channelId: channel.id })).rejects.toMatchObject({ statusCode: 404 })
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: a.id } })).lastSeq).toBe(0)
  })

  it('refuses deleting a channel records point at, and deletes a conversation with its channels and their records', async () => {
    const conversation = await createConversation()
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: `person:${conversation.openedById}` } })
    await says(conversation.id, 'private', { channelId: channel.id })

    await expect(prisma.conversationChannel.delete({ where: { id: channel.id } })).rejects.toThrow()
    await prisma.conversation.delete({ where: { id: conversation.id } })
    expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id } })).toBe(0)
    expect(await prisma.conversationChannel.count({ where: { conversationId: conversation.id } })).toBe(0)
  })

  it('keeps the main conversation numbers unique, by the index the migration adds', async () => {
    const conversation = await createConversation()
    await says(conversation.id, 'one')
    await expect(prisma.conversationMessage.create({
      data: { conversationId: conversation.id, seq: 1, role: 'PERSON', kind: 'TEXT', body: 'x' },
    })).rejects.toThrow()
  })
})
