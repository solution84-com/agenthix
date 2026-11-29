/**
 * What a RESULT card names of the artefacts its work published (resultArtefacts.ts), against the real test database:
 * what its place published in its part since the work began; nothing an earlier brief to the same worker published
 * while this one was queued, and no start moved by the lead's own calls; nothing deleted; and nothing from a place
 * beyond the card's own label, so no reader of the card is given a title they cannot open.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createConversation, createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { sealJson, sealText } from '../../sealing'
import { createMailbox } from '../mailbox'
import { notifyCard } from '../notify'
import { readMessages } from '../../store/messages'
import { artefactsOfWork } from '../resultArtefacts'
import { createOperation } from '../../store/operations'
import type { ConversationEvents } from '../events'

const at = (minutes: number) => new Date(Date.UTC(2026, 10, 28, 12, minutes))

async function world() {
  const person = await createUserWithRole('MEMBER')
  const conversation = await createConversation({ openedById: person.id })
  const place = `person:${person.id}`
  return { person, conversation, place }
}

/** A brief to the conversation's standing worker, labelled and routed by hq as start_work's is. */
async function operation(conversationId: string, personId: string, data: Record<string, unknown> = {}) {
  const row = await createOperation(prisma, {
    data: {
      conversationId, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: `k-${Math.random()}`,
      state: 'COMPLETED', title: sealText('Make the launch page'), authorisedById: personId,
      boundaryType: 'user', boundaryId: personId, workerSessionId: 'worker-1', createdAt: at(10),
      resultSummary: sealJson({ summary: 'Made index.html.', stated: true }), ...data,
    } as never,
    select: { id: true },
  })
  return prisma.operation.findUniqueOrThrow({ where: { id: row.id } })
}

const endedAt = (operationId: string, when: Date) => prisma.$executeRaw`UPDATE "Operation" SET "updatedAt" = ${when} WHERE id = ${operationId}`

let n = 0
async function artefact(conversationId: string, place: string, data: Record<string, unknown> = {}) {
  n += 1
  return prisma.conversationArtefact.create({
    data: {
      id: `a${String(n).padStart(4, '0')}`, conversationId, title: `Artefact ${n}`, kind: 'page', entry: 'index.html',
      madeInPlace: place, sourcePlaces: [place], contentId: 'c', firstShownAt: at(20), publishedAt: at(20), ...data,
    } as never,
  })
}

describe('the artefacts a piece of work published', () => {
  it('names what its place published in its part since the work began, new or updated', async () => {
    const { person, conversation, place } = await world()
    const op = await operation(conversation.id, person.id)
    expect(op).toMatchObject({ sourcePlaces: [place], channelId: null })
    const made = await artefact(conversation.id, place)
    const updated = await artefact(conversation.id, place, { firstShownAt: at(1), publishedAt: at(25) })
    await artefact(conversation.id, place, { firstShownAt: at(1), publishedAt: at(2) })
    await artefact(conversation.id, place, { deletedAt: at(30) })

    expect(await artefactsOfWork(op)).toEqual([
      { id: updated.id, title: updated.title, kind: 'page', first: false },
      { id: made.id, title: made.title, kind: 'page', first: true },
    ])
  })

  it('leaves out what an earlier brief to the same worker published while this one was queued', async () => {
    const { person, conversation, place } = await world()
    const earlier = await operation(conversation.id, person.id, { createdAt: at(5) })
    await endedAt(earlier.id, at(15))
    const op = await operation(conversation.id, person.id)
    await artefact(conversation.id, place, { firstShownAt: at(12), publishedAt: at(12) })
    const mine = await artefact(conversation.id, place)

    expect((await artefactsOfWork(op)).map(a => a.id)).toEqual([mine.id])
  })

  it("is not moved by the lead's own calls that end while the work runs", async () => {
    const { person, conversation, place } = await world()
    const op = await operation(conversation.id, person.id)
    const call = await createOperation(prisma, {
      data: {
        conversationId: conversation.id, kind: 'TOOL', mode: 'FOREGROUND', toolName: 'list_projects', idempotencyKey: `k-${Math.random()}`,
        state: 'COMPLETED', title: sealText('List projects'), authorisedById: person.id, boundaryType: 'user', boundaryId: person.id,
      },
      select: { id: true },
    })
    await endedAt(call.id, at(30))
    const mine = await artefact(conversation.id, place)

    expect((await artefactsOfWork(op)).map(a => a.id)).toEqual([mine.id])
  })

  it("names what a project's work published in that project's channel", async () => {
    const person = await createUserWithRole('MEMBER')
    const project = await createProject()
    await joinProjectAs(project.id, person.id)
    const conversation = await createConversation({ openedById: person.id, home: 'PROJECT', projectId: project.id })
    const place = `project:${project.id}`
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place } })
    const op = await prisma.operation.create({
      data: {
        conversationId: conversation.id, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: `k-${Math.random()}`,
        state: 'COMPLETED', title: sealText('Make the launch page'), authorisedById: person.id, boundaryType: 'project', boundaryId: project.id,
        workerSessionId: 'worker-2', createdAt: at(10), channelId: channel.id, sourcePlaces: [place],
      },
    })
    const made = await artefact(conversation.id, place, { channelId: channel.id })
    await artefact(conversation.id, place)

    expect((await artefactsOfWork(op)).map(a => a.id)).toEqual([made.id])
  })

  it("names nothing from a place beyond the card's label, nor from another part @security", async () => {
    const { person, conversation, place } = await world()
    const op = await operation(conversation.id, person.id)
    await artefact(conversation.id, place, { sourcePlaces: [place, 'project:elsewhere'] })
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place } })
    await artefact(conversation.id, place, { channelId: channel.id })

    expect(await artefactsOfWork(op)).toEqual([])
  })

  it('carries them on the card the mailbox writes', async () => {
    const { person, conversation, place } = await world()
    const op = await operation(conversation.id, person.id)
    const made = await artefact(conversation.id, place, { title: 'Storefront 2.0 launch announcement' })
    const events: ConversationEvents = {
      message: vi.fn(), messageUpdated: vi.fn(), delta: vi.fn(), turn: vi.fn(), operation: vi.fn(), operationLines: vi.fn(),
    }
    await createMailbox({ schedule: vi.fn(), notify: notifyCard, events }).operationEnded(op.id)

    const [card] = await readMessages(conversation.id, { limit: 1 })
    expect(card!.body).toMatchObject({ artefacts: [{ id: made.id, title: 'Storefront 2.0 launch announcement', kind: 'page', first: true }] })
  })
})
