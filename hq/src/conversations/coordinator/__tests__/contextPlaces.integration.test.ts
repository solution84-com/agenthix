/**
 * A turn's context's source places (adr-0206; security rule 16), against the real test database: a reply after a
 * place's result carries that place, from the card in its window, from a segment that folded it, or from the ledger
 * entry it left; what the window did not give the model adds nothing.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createConversation, createProject } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { appendMessage } from '../../store/messages'
import { createOperation } from '../../store/operations'
import { sealText } from '../../sealing'
import { contextPlaces } from '../contextPlaces'

async function resultIn(conversationId: string, projectId: string, authorisedById: string) {
  const op = await createOperation(prisma, {
    data: {
      conversationId, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: `k-${projectId}`,
      state: 'COMPLETED', title: sealText('Check refunds'), authorisedById, boundaryType: 'project', boundaryId: projectId,
    },
    select: { id: true },
  })
  const card = await appendMessage({
    conversationId, role: 'PLATFORM', kind: 'RESULT', operationId: op.id,
    body: { title: 'Check refunds', outcome: 'completed', summary: 'All fine' } as never,
  })
  return { op, card }
}

describe("a turn's context's places", () => {
  it("are the place of a result in its window, and nothing for a person's own words", async () => {
    const conversation = await createConversation()
    const payments = await createProject()
    const ask = await appendMessage({ conversationId: conversation.id, role: 'PERSON', kind: 'TEXT', body: { text: 'check' } })
    const { card } = await resultIn(conversation.id, payments.id, conversation.openedById)

    // A person's own words carry no place (collaboration, section 4): they are the person's, whatever they mention.
    expect(await contextPlaces(conversation.id, [ask.message.id, card.message.id], [])).toEqual([`project:${payments.id}`])
    expect(await contextPlaces(conversation.id, [ask.message.id], [])).toEqual([])
  })

  it("take a folded result's place from its segment, and an open operation's from the ledger head", async () => {
    const conversation = await createConversation()
    const [payments, storefront] = [await createProject(), await createProject()]
    const segment = await prisma.conversationSegment.create({
      data: {
        conversationId: conversation.id, firstSeq: 1, lastSeq: 2, firstAt: new Date(), lastAt: new Date(), brief: 'b', summary: 's',
        ledgerHead: [], sourcePlaces: [`project:${payments.id}`],
      },
    })
    const { op } = await resultIn(conversation.id, storefront.id, conversation.openedById)
    const opened = {
      id: segment.id, firstSeq: 1, lastSeq: 2, firstAt: '', lastAt: '', brief: 'b', summary: 's',
      ledgerHead: [{ id: 'e1', kind: 'open-operation' as const, text: 'Check refunds', operationId: op.id, at: '' }],
    }

    expect(await contextPlaces(conversation.id, [], [opened])).toEqual([`project:${payments.id}`, `project:${storefront.id}`].sort())
  })

  it("never read another conversation's records", async () => {
    const [a, b] = [await createConversation(), await createConversation()]
    const said = await appendMessage({ conversationId: b.id, role: 'PERSON', kind: 'TEXT', body: { text: 'elsewhere' } })
    expect(await contextPlaces(a.id, [said.message.id], [])).toEqual([])
  })
})
