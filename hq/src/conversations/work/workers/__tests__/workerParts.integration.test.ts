/**
 * start_work against the real test database (the unit's collaboration spec, section 6, Workers): work started from a
 * person's Private channel and from the main conversation in the same place runs on two standing workers, each
 * reused for its own part's follow-ups.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../../../test/db'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../../agents/dispatchService', () => import('../../../../test/fakes/dispatchService'))
vi.mock('../../../../sessions/siteRuntimeStore', () => import('../../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../coordinator/mailbox', async () => {
  const { spyMailbox } = await import('./workerFixtures')
  const { createSettleOperation } = await import('../../settle')
  const mailbox = spyMailbox()
  return { mailbox, settleOperation: createSettleOperation(() => mailbox) }
})

import { appendMessage } from '../../../store/messages'
import { openPrivateChannel } from '../../../store/routing'
import { createStartWorkTool } from '../startWork'
import { NEVER_ABORTED, world, type World } from './workerFixtures'

let w: World
const tool = createStartWorkTool({ moveOn: () => {} })

beforeEach(async () => { w = await world() })

/** A turn that took the person's message in `channelId` (null: the main conversation). */
async function turnIn(channelId: string | null, turnId: string) {
  await appendMessage({ conversationId: w.conversation.id, role: 'PERSON', kind: 'TEXT', body: { text: 'Look' }, authorId: w.person.id, turnId, ...(channelId && { channelId }) })
  return { ...w.capability, turnId }
}

async function workerOf(capability: World['capability'], text: string) {
  const outcome = await tool.run(capability, { boundary: w.project.key, title: text, brief: text }, NEVER_ABORTED)
  if (outcome.status !== 'accepted') throw new Error(`not admitted: ${JSON.stringify(outcome)}`)
  return prisma.operation.findUniqueOrThrow({ where: { id: outcome.operationId }, select: { workerSessionId: true, channelId: true } })
}

describe('start_work from a Private channel and from the main conversation @SC-960', () => {
  it('runs in different sessions in the same place, each kept for its own part', async () => {
    const own = await openPrivateChannel(prisma, w.conversation.id, w.person.id)
    const fromMain = await workerOf(await turnIn(null, 'turn-main'), 'Check the checkout')
    const fromPrivate = await workerOf(await turnIn(own, 'turn-private'), 'Check my notes')
    expect(fromPrivate.channelId).toBe(own)
    expect(fromPrivate.workerSessionId).not.toBe(fromMain.workerSessionId)
    const session = await prisma.agentSession.findUniqueOrThrow({ where: { id: fromPrivate.workerSessionId! } })
    expect(session.workerChannelId).toBe(own)
    expect((await workerOf(await turnIn(own, 'turn-private-2'), 'And the rest')).workerSessionId).toBe(fromPrivate.workerSessionId)
    expect((await workerOf(await turnIn(null, 'turn-main-2'), 'And the cart')).workerSessionId).toBe(fromMain.workerSessionId)
  })
})
