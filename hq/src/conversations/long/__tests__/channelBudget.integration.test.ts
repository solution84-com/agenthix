/**
 * A channel's turn stays inside the model's window whatever the main conversation's size (the unit's collaboration
 * spec, section 6), against the real test database: a channel's fold keeps only what fits under the low mark after the
 * main window its turn reads, folds nothing of the main conversation, and stops asking the model once there is too
 * little of its own to fold.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../../test/db'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { access, endedTurnIn, setup, sharedConversation } from './channelFixture'
import { COMPACT_HIGH_MARK } from '../../../shared/conversations/protocol'
import type { LeadMessage } from '../../contract'
import { assembleContext } from '../../coordinator/context'
import { appendMessage } from '../../store/messages'
import { estimateTokens } from '../windows'

const WINDOW = 1_000

const wordsOf = (m: LeadMessage) => ('content' in m ? (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)) : JSON.stringify(m))
const sizeOf = (messages: readonly LeadMessage[]) => messages.reduce((sum, m) => sum + estimateTokens(wordsOf(m)), 0)

/** A main conversation just under the high mark, and a channel larger than the window has room for beside it. */
async function crowded() {
  const fixture = await sharedConversation()
  await fixture.say(null, 'Main', 6)
  await fixture.say(fixture.pay.id, 'Pay', 10)
  return fixture
}

async function channelTurnContext(conversationId: string, channelId: string, sam: string) {
  const asked = await appendMessage({ conversationId, role: 'PERSON', kind: 'TEXT', authorId: sam, channelId, body: { text: 'And now?' } })
  const row = await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } })
  return assembleContext({ ...row, agentId: row.agentId! } as never, row.agentId!, {
    turnId: `turn-${asked.message.id}`, trigger: 'MESSAGE', actingUserId: sam, inputIds: [asked.message.id], channelId,
  })
}

describe("a channel's turn beside a large main conversation @SC-2284", () => {
  it("fits the model's window once the channel is folded down to what is left after the main window", async () => {
    const { compactor } = setup()
    const { conversation, pay, sam } = await crowded()
    const before = await channelTurnContext(conversation.id, pay.id, sam.id)
    const main = sizeOf(before.messages.filter(m => wordsOf(m).includes('Main ')))
    // The main window alone is under the high mark; with the channel's own words beside it, the turn would not fit.
    expect(main).toBeLessThan(COMPACT_HIGH_MARK * WINDOW)
    expect(sizeOf(before.messages)).toBeGreaterThan(WINDOW)

    expect(await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id })).not.toBeNull()
    const after = await channelTurnContext(conversation.id, pay.id, sam.id)
    expect(sizeOf(after.messages)).toBeLessThan(WINDOW)
    expect(JSON.stringify(after.messages)).not.toContain('Pay answer 9')
  })

  it('folds nothing of the main conversation, and gives its summariser nothing of it', async () => {
    const { compactor, requests, sent } = setup()
    const { conversation, pay } = await crowded()
    const mainBefore = await prisma.conversationMessage.count({ where: { conversationId: conversation.id, channelId: null } })
    await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id })
    expect(await prisma.conversationSegment.count({ where: { conversationId: conversation.id, channelId: null } })).toBe(0)
    expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id, channelId: null } })).toBe(mainBefore)
    expect(requests).toHaveLength(1)
    expect(sent(0)).not.toContain('Main question')
  })

  it('stays due while the main window is large, but calls no model until the channel has enough to fold; the main fold ends it', async () => {
    const { compactor, requests } = setup()
    const { conversation, pay, sam, say } = await crowded()
    await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id })
    expect(requests).toHaveLength(1)

    // A short exchange since: the next channel turn still measured past the high mark, as the main window is large.
    await appendMessage({ conversationId: conversation.id, role: 'PERSON', kind: 'TEXT', authorId: sam.id, channelId: pay.id, turnId: 'short', body: { text: 'ok?' } })
    await appendMessage({ conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', channelId: pay.id, turnId: 'short', body: { text: 'ok.' } })
    await endedTurnIn(conversation.id, pay.id, 750, sam.id)
    expect(await compactor.due(conversation.id, access.model, pay.id)).toBe(true)
    expect(await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id })).toBeNull()
    expect(requests).toHaveLength(1)

    // Enough of the channel's own words again: one more fold, and only one.
    await say(pay.id, 'More', 1)
    expect(await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id })).not.toBeNull()
    expect(requests).toHaveLength(2)

    // The main conversation's own fold shrinks its window: the channel's next turn measures under the high mark.
    await compactor.compact(conversation.id, access, 'marks')
    await endedTurnIn(conversation.id, pay.id, 400, sam.id)
    expect(await compactor.due(conversation.id, access.model, pay.id)).toBe(false)
  })
})
