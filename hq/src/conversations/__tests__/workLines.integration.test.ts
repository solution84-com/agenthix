/**
 * The lines hq writes about a piece of work go to the part of the conversation that work is in, against the real test
 * database (the unit's collaboration spec, section 5: the one rule, at write). Sam and Mia are in a Storefront
 * conversation; only Sam can access Payments, where the work is.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createProject, createUserWithRole, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')
vi.mock('../coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))

import type { ActionBody } from '../../shared/conversations/protocol'
import { conversationOfRun, writeSkillLine } from '../../assets/proposals/card'
import { MERGE_CARD_TOOL } from '../../branches/mergeCardArgs'
import { sealJson, sealText } from '../sealing'
import { createOperation } from '../store/operations'
import { answerRequest } from '../work/toolCalls/answer'

async function world() {
  const [sam, mia] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const [storefront, payments] = await Promise.all([createProject(), createProject()])
  await Promise.all([joinProjectAs(storefront.id, sam.id), joinProjectAs(storefront.id, mia.id), joinProjectAs(payments.id, sam.id)])
  const conversation = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id })
  await prisma.conversationMember.create({ data: { conversationId: conversation.id, personId: mia.id } })
  return { sam, payments, storefrontId: storefront.id, conversationId: conversation.id }
}

const linesOf = (conversationId: string) => prisma.conversationMessage.findMany({
  where: { conversationId, kind: { in: ['ACTION', 'NOTICE'] } }, select: { channelId: true, sourcePlaces: true },
})
const channelOf = (conversationId: string, projectId: string) =>
  prisma.conversationChannel.findFirstOrThrow({ where: { conversationId, place: `project:${projectId}` }, select: { id: true } })

describe('what a run asks is in the part its work is in', () => {
  it('for work started in a person\'s own part, though everyone can access the place it is about', async () => {
    const { sam, storefrontId, conversationId } = await world()
    const place = `person:${sam.id}`
    const own = await prisma.conversationChannel.create({ data: { conversationId, place } })
    const about = { conversationId, kind: 'TOOL' as const, mode: 'BACKGROUND' as const, title: sealText('t'), authorisedById: sam.id, boundaryType: 'project' as const, boundaryId: storefrontId }
    const runId = `own-run-${conversationId}`
    await prisma.operation.create({ data: { ...about, kind: 'WORKER', toolName: 'start_work', idempotencyKey: runId, state: 'RUNNING', runId, channelId: own.id, sourcePlaces: [`project:${storefrontId}`, place] } })
    const ask = (idempotencyKey: string, fromRun?: string) => createOperation(prisma, { data: { ...about, toolName: MERGE_CARD_TOOL, idempotencyKey, state: 'WAITING_FOR_APPROVAL' }, ...(fromRun && { fromRun }) })
    const kept = await ask('a', runId)
    expect(kept.channelId).toBe(own.id)
    expect([...kept.sourcePlaces].sort()).toEqual([place, `project:${storefrontId}`].sort())
    // A run of another conversation, and no run: where its place puts it, as before.
    for (const row of [await ask('b', 'another-run'), await ask('c')]) expect(row).toMatchObject({ channelId: null, sourcePlaces: [`project:${storefrontId}`] })
  })
})

describe('a line about work is in the part the work is in', () => {
  it('the card of a skill the work proposed, and none once the work is gone', async () => {
    const { sam, payments, conversationId } = await world()
    const runId = `site-run-${conversationId}`
    const op = await createOperation(prisma, {
      data: {
        conversationId, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: runId, state: 'RUNNING',
        title: sealText('Refunds'), authorisedById: sam.id, boundaryType: 'project', boundaryId: payments.id, runId,
      },
    })
    expect(await conversationOfRun(runId)).toBe(conversationId)
    const body = { text: 'Kernel proposed refund-review' } as ActionBody
    await writeSkillLine(conversationId, runId, body, 'skill-proposal:p1')
    const { id } = await channelOf(conversationId, payments.id)
    expect(await linesOf(conversationId)).toEqual([{ channelId: id, sourcePlaces: [`project:${payments.id}`] }])

    await prisma.operation.delete({ where: { id: op.id } })
    await writeSkillLine(conversationId, runId, body, 'skill-outcome:p1')
    expect(await prisma.conversationMessage.count({ where: { conversationId, clientMessageId: 'skill-outcome:p1' } })).toBe(0)
  })

  it('an answer that could not be carried out', async () => {
    const { sam, payments, conversationId } = await world()
    const card = await createOperation(prisma, {
      data: {
        conversationId, kind: 'TOOL', mode: 'BACKGROUND', toolName: MERGE_CARD_TOOL, idempotencyKey: `merge-card:gone:${conversationId}`,
        state: 'WAITING_FOR_APPROVAL', title: sealText('Merge fix/refunds into main'), authorisedById: sam.id, boundaryType: 'project', boundaryId: payments.id,
        args: sealJson({ branchId: 'gone', workspaceId: 'w1', branch: 'fix/refunds', main: 'main', expectedMain: 'a'.repeat(40), message: 'Refunds', agentId: 'a1', agentName: 'Kernel' }),
      },
    })
    await expect(answerRequest({ conversationId, operationId: card.id, answer: 'approve', note: null, answererId: sam.id, via: { kind: 'card', clientMessageId: 'press-1' } }))
      .rejects.toThrow('fix/refunds is not open any more')
    const { id } = await channelOf(conversationId, payments.id)
    expect(await linesOf(conversationId)).toEqual([{ channelId: id, sourcePlaces: [`project:${payments.id}`] }])
  })
})
