/**
 * A branch named after its conversation takes what the person first asked in the main conversation only: never a
 * message in a place's channel or someone's Private channel, which the workspace's other readers may not read.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createProject } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { sealJson } from '../../conversations/sealing'
import { firstAsk } from '../whose'

async function personMessage(conversationId: string, text: string, at: Date, channel?: { id: string; place: string }) {
  await prisma.conversationMessage.create({
    data: {
      conversationId, seq: 1, role: 'PERSON', kind: 'TEXT', body: sealJson({ text }), createdAt: at,
      channelId: channel?.id ?? null, sourcePlaces: channel ? [channel.place] : [],
    } as any,
  })
}

describe('firstAsk', () => {
  it('never takes a channel message, even when it is the oldest', async () => {
    const conversation = await createConversation()
    const payments = await createProject()
    const place = `project:${payments.id}`
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place } })
    await personMessage(conversation.id, 'The Payments budget is 40k', new Date('2026-11-01T10:00:00Z'), { id: channel.id, place })
    expect(await firstAsk(conversation.id)).toBeNull()
    await personMessage(conversation.id, 'Plan the launch', new Date('2026-11-01T10:05:00Z'))
    expect(await firstAsk(conversation.id)).toBe('Plan the launch')
  })

  it('never takes a Private message', async () => {
    const conversation = await createConversation()
    const place = `person:${conversation.openedById}`
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place } })
    await personMessage(conversation.id, 'my salary is', new Date('2026-11-01T09:00:00Z'), { id: channel.id, place })
    await personMessage(conversation.id, 'Write the release notes', new Date('2026-11-01T09:01:00Z'))
    expect(await firstAsk(conversation.id)).toBe('Write the release notes')
  })
})
