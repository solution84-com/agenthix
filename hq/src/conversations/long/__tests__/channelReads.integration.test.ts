/**
 * What a channel's compaction leaves to its readers, against the real test database (the unit's collaboration spec,
 * section 6; security rules 4, 10 and 16): a channel's turn after a fold reads that channel's summary and not its folded
 * words, never a summary of the main conversation, and carries the summary's places; and an event about a channel
 * reaches only the people who read it.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../../test/db'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { access, setup, sharedConversation } from './channelFixture'
import { assembleContext } from '../../coordinator/context'
import { entitledAmong } from '../../coordinator/entitledEmit'
import { audienceDeps } from '../../coordinator/entitledAudience'
import { appendMessage } from '../../store/messages'

describe("a channel's turn after its fold @SC-2284", () => {
  it("reads the channel's summary, not its folded words, nothing of the main conversation's summary, and carries the summary's places", async () => {
    const { compactor } = setup()
    const { conversation, pay, sam, payments, say } = await sharedConversation()
    await say(null, 'Main', 10)
    await compactor.compact(conversation.id, access, 'marks')
    await say(pay.id, 'Pay', 10)
    const mainMessages = await prisma.conversationMessage.count({ where: { conversationId: conversation.id, channelId: null } })
    const folded = (await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id }))!
    // The channel's fold writes nothing in the main conversation.
    expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id, channelId: null } })).toBe(mainMessages)
    const asked = await appendMessage({ conversationId: conversation.id, role: 'PERSON', kind: 'TEXT', authorId: sam.id, channelId: pay.id, body: { text: 'And now?' } })

    const row = await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })
    const context = await assembleContext(
      { ...row, agentId: row.agentId! } as never, row.agentId!,
      { turnId: 'turn-ch', trigger: 'MESSAGE', actingUserId: sam.id, inputIds: [asked.message.id], channelId: pay.id },
    )
    const system = JSON.stringify(context.system)
    const messages = JSON.stringify(context.messages)
    // Main's summary was the first call, the channel's the second.
    expect(system).toContain('Summary 2')
    expect(system).toContain(folded.segmentId)
    expect(system).not.toContain('Summary 1')
    expect(messages).not.toContain('Pay question 0 ')
    expect(messages).toContain('And now?')
    expect(context.sourcePlaces).toContain(`project:${payments.id}`)
  })
})

describe('an event about a channel', () => {
  it('reaches only the people who read that channel', async () => {
    const { conversation, pay, samOwn, miaOwn, sam, mia } = await sharedConversation()
    const other = await sharedConversation()
    const present = [sam.id, mia.id]
    const told = async (channel: string) => [...(await entitledAmong(conversation.id, { channel }, present, audienceDeps))]

    expect(await told(samOwn.id)).toEqual([sam.id])
    expect(await told(miaOwn.id)).toEqual([mia.id])
    expect(await told(pay.id)).toEqual([sam.id])
    expect(await told(other.pay.id)).toEqual([])
    expect(await told('no-such-channel')).toEqual([])
  })
})
