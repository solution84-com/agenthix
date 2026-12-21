/**
 * A deleted place takes its records (adr-0206; the unit's collaboration safeguards, section 6 and security rule 23),
 * against the real test database: deleting a project deletes every message, operation and segment sourced from it
 * in every conversation, the reply drawn from its result among them, and the ledger entries they gave, in the same
 * step; nothing else goes, and nothing loses its label.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createConversation, createProject, joinProjectAs } from '../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../test/db')
  const { HttpError } = await vi.importActual<any>('wasp/server')
  return { prisma, HttpError, Prisma: (await import('@prisma/client')).Prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { deleteProject } from '../../projects/projectService'
import { appendMessage } from '../store/messages'
import { createOperation } from '../store/operations'
import { conversationRecordErasure } from '../placeErasure'
import { sealText } from '../sealing'

/** Sam's own conversation: plain talk, work in Payments with its card, then a plain answer drawn from it. */
async function conversationUsing(paymentsId: string) {
  const conversation = await createConversation()
  // Sam works in Payments, so nothing of it is routed out of his own conversation's main part.
  await joinProjectAs(paymentsId, conversation.openedById)
  const talk = await appendMessage({ conversationId: conversation.id, role: 'PERSON', kind: 'TEXT', body: { text: 'check refunds' } })
  const op = await createOperation(prisma, {
    data: {
      conversationId: conversation.id, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: 'k1',
      state: 'COMPLETED', title: sealText('Check refunds'), authorisedById: conversation.openedById, boundaryType: 'project', boundaryId: paymentsId,
    },
    select: { id: true },
  })
  const card = await appendMessage({
    conversationId: conversation.id, role: 'PLATFORM', kind: 'RESULT', operationId: op.id,
    body: { title: 'Check refunds', outcome: 'completed', summary: '3 refunds over the limit' } as never,
  })
  const answer = await appendMessage({
    conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', body: { text: 'Three are over the limit.' }, alsoFrom: [`project:${paymentsId}`],
  })
  await prisma.conversationSegment.create({
    data: {
      conversationId: conversation.id, firstSeq: 1, lastSeq: 3, firstAt: new Date(), lastAt: new Date(), brief: 'b', summary: 's',
      ledgerHead: [], sourcePlaces: [`person:${conversation.openedById}`, `project:${paymentsId}`],
    },
  })
  await prisma.conversation.update({
    where: { id: conversation.id },
    data: { ledger: [
      { id: 'e1', kind: 'open-operation', text: 'Check refunds', operationId: op.id, at: new Date().toISOString() },
      { id: 'e2', kind: 'decision', text: 'Refunds over the limit', sourceSeq: answer.message.seq, at: new Date().toISOString() },
      { id: 'e3', kind: 'keep', text: 'Sam prefers short answers', sourceSeq: talk.message.seq, at: new Date().toISOString() },
    ] },
  })
  return { conversation, talk, op, card, answer }
}

describe('deleting a project @SC-2270', () => {
  it("deletes its records in another conversation, the reply drawn from its result among them, and keeps the rest", async () => {
    const payments = await createProject()
    const { conversation, talk, op } = await conversationUsing(payments.id)

    await deleteProject(payments.id)

    const left = await prisma.conversationMessage.findMany({ where: { conversationId: conversation.id }, select: { id: true, sourcePlaces: true } })
    // Sam's own words carry no place (collaboration, section 4), and stay.
    expect(left).toEqual([{ id: talk.message.id, sourcePlaces: [] }])
    expect(await prisma.operation.findUnique({ where: { id: op.id } })).toBeNull()
    expect(await prisma.conversationSegment.count({ where: { conversationId: conversation.id } })).toBe(0)
    const row = await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })
    expect((row.ledger as Array<{ id: string }>).map(e => e.id)).toEqual(['e3'])
    // Numbers are never given back.
    expect(row.lastSeq).toBe(3)
  })

  it('deletes the notifications about its work, and keeps the others', async () => {
    const payments = await createProject()
    const { conversation, op, card } = await conversationUsing(payments.id)
    const person = conversation.openedById
    const about = (data: { operationId?: string; subjectKey?: string }) => prisma.notification.create({
      data: { userId: person, type: 'conversation_result', title: 'Ada', body: '3 refunds over the limit', conversationId: conversation.id, ...data },
    })
    await about({ operationId: op.id, subjectKey: `card:${card.message.id}` })
    // A card's notice that names only its card goes too.
    await about({ subjectKey: `card:${card.message.id}` })
    const kept = await about({ subjectKey: 'card:another' })

    await deleteProject(payments.id)

    expect((await prisma.notification.findMany({ where: { userId: person }, select: { id: true } })).map(n => n.id)).toEqual([kept.id])
  })

  it('deletes the notifications that name it or one of its tasks by link, and keeps those of a project whose key only starts alike', async () => {
    const payments = await createProject({ key: 'PAY' })
    await createProject({ key: 'PAYX' })
    const person = (await createConversation()).openedById
    const notice = (actionUrl: string) => prisma.notification.create({ data: { userId: person, type: 'task_waiting', title: 't', body: 'b', actionUrl } })
    await notice('/tasks/PAY-3')
    await notice('/projects/PAY')
    await notice('/projects/PAY/board')
    const kept = await notice('/tasks/PAYX-3')
    const routine = await prisma.routine.create({ data: {
      projectId: payments.id, title: 'Weekly summary', agentId: (await createAgent()).id, onBehalfOfUserId: person, cron: '0 9 * * *', timezone: 'UTC',
    } })
    await prisma.notification.create({ data: { userId: person, type: 'routine_failing', title: 't', body: 'b', subjectKey: routine.id } })

    await deleteProject(payments.id)

    expect((await prisma.notification.findMany({ where: { userId: person }, select: { id: true } })).map(n => n.id)).toEqual([kept.id])
  })

  it('clears the voice recaps of the conversations its deletion touches, and keeps the others of the same person', async () => {
    const payments = await createProject()
    const { conversation } = await conversationUsing(payments.id)
    const homed = await createConversation({ home: 'PROJECT', projectId: payments.id, openedById: conversation.openedById })
    const unrelated = await createConversation({ openedById: conversation.openedById })
    for (const c of [conversation, homed, unrelated]) {
      await prisma.conversation.update({ where: { id: c.id }, data: { voiceRecap: 'Three refunds in Payments are over the limit.' } })
    }

    await deleteProject(payments.id)

    const recap = async (id: string) => (await prisma.conversation.findUniqueOrThrow({ where: { id } })).voiceRecap
    expect(await recap(conversation.id)).toBeNull()
    expect(await recap(homed.id)).toBeNull()
    expect(await recap(unrelated.id)).toBe('Three refunds in Payments are over the limit.')
  })

  it('leaves the records of other places alone', async () => {
    const [payments, storefront] = [await createProject(), await createProject()]
    const { conversation } = await conversationUsing(storefront.id)

    await deleteProject(payments.id)

    expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id } })).toBe(3)
    expect(await prisma.operation.count({ where: { conversationId: conversation.id } })).toBe(1)
  })

  it("deletes a project conversation's records, its people's own words included, as before", async () => {
    const payments = await createProject()
    const inProject = await createConversation({ home: 'PROJECT', projectId: payments.id })
    await appendMessage({ conversationId: inProject.id, role: 'PERSON', kind: 'TEXT', body: { text: 'hello' } })

    await deleteProject(payments.id)

    expect(await prisma.conversationMessage.count({ where: { conversationId: inProject.id } })).toBe(0)
  })

  it("deletes its channels, with what they hold", async () => {
    const payments = await createProject()
    const conversation = await createConversation()
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: `project:${payments.id}` } })
    await appendMessage({ conversationId: conversation.id, role: 'PERSON', kind: 'TEXT', body: { text: 'payments only' }, channelId: channel.id })

    await deleteProject(payments.id)

    expect(await prisma.conversationChannel.count({ where: { id: channel.id } })).toBe(0)
    expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id } })).toBe(0)
  })
})

describe("erasing a person's own space", () => {
  it("takes the records sourced from it in someone else's conversation", async () => {
    const mine = await createConversation()
    const theirs = await createConversation()
    const op = await createOperation(prisma, {
      data: {
        conversationId: theirs.id, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: 'k2',
        state: 'COMPLETED', title: sealText('In their space'), authorisedById: mine.openedById, boundaryType: 'user', boundaryId: mine.openedById,
      },
      select: { id: true },
    })
    await appendMessage({ conversationId: theirs.id, role: 'PLATFORM', kind: 'RESULT', operationId: op.id, body: { title: 't', outcome: 'completed', summary: 's' } as never })
    await appendMessage({ conversationId: theirs.id, role: 'PERSON', kind: 'TEXT', body: { text: 'theirs' } })

    await prisma.$transaction(await conversationRecordErasure(prisma, [{ type: 'user', id: mine.openedById }]))

    expect(await prisma.operation.count({ where: { id: op.id } })).toBe(0)
    const left = await prisma.conversationMessage.findMany({ where: { conversationId: theirs.id }, select: { sourcePlaces: true } })
    // Their own words carry no place, and stay.
    expect(left).toEqual([{ sourcePlaces: [] }])
  })
})
