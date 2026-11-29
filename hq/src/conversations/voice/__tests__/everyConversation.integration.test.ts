/**
 * Dictation and Read aloud work in every conversation (the unit's collaboration safeguards, section 8; security rule
 * 24), against the real test database: Mia, in Sam's own space with him, is given a speech token and hears an answer
 * read aloud, on her own speech access; a channel's answer is read to a reader of the channel and to nobody else. The
 * speech services' network is the only stand-in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createAgent, createConversation, createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 5).toString('base64')

const spoken = vi.hoisted(() => ({ texts: [] as string[] }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../voice/inworldAdapter', () => ({
  inworldTtsAdapter: { synthesize: async (text: string) => { spoken.texts.push(text); return Buffer.from('sound') } },
}))

import { setUpVoiceProviders } from './voiceFixtures'
import { appendMessage } from '../../store/messages'
import { getSpeechToken } from '../../../voice/speechTokenAction'
import { speakAnswer } from '../listen'
import { NOT_AN_ANSWER } from '../listen'

const ctx = (user: { id: string }) => ({ user, entities: {} }) as any
const originalFetch = global.fetch

async function samAndMia() {
  await setUpVoiceProviders()
  const sam = await createUserWithRole('MEMBER')
  const mia = await createUserWithRole('MEMBER')
  const agent = await createAgent({ name: 'Kernel' })
  const conversation = await createConversation({ openedById: sam.id, agentId: agent.id })
  await prisma.conversationMember.create({ data: { conversationId: conversation.id, personId: mia.id, role: 'MEMBER', addedById: sam.id } })
  return { sam, mia, agent, conversation }
}

beforeEach(() => {
  spoken.texts = []
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ token: 't', expires_in_seconds: 600 }) }) as any
})
afterEach(() => { global.fetch = originalFetch })

describe('dictation in a conversation of two people', () => {
  it('gives a speech token to the home\'s person, and to the other on their own access', async () => {
    const { sam, mia, conversation } = await samAndMia()
    await expect(getSpeechToken({ conversationId: conversation.id }, ctx(sam))).resolves.toMatchObject({ token: 't' })
    await expect(getSpeechToken({ conversationId: conversation.id }, ctx(mia))).resolves.toMatchObject({ token: 't' })
  })

  it('still refuses someone who is not in the conversation', async () => {
    const { conversation } = await samAndMia()
    const stranger = await createUserWithRole('MEMBER')
    await expect(getSpeechToken({ conversationId: conversation.id }, ctx(stranger))).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('Read aloud in a conversation of two people', () => {
  it('reads a main answer to Mia, who cannot act in Sam\'s space', async () => {
    const { mia, agent, conversation } = await samAndMia()
    // An answer drawn from nothing of Sam's space stays in the main conversation, which Mia reads (store/messages.ts).
    const { message } = await appendMessage({ conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', body: { text: 'Three cards are open.' }, agentId: agent.id, onlyFrom: true })
    expect(message.channelId ?? null).toBeNull()
    const result = await speakAnswer({ conversationId: conversation.id, messageId: message.id, part: 0 }, ctx(mia))
    expect(result).toEqual({ audio: Buffer.from('sound').toString('base64'), parts: 1 })
    expect(spoken.texts).toEqual(['Three cards are open.'])
  })

  it('reads a channel\'s answer to a reader of the channel, and nothing of it to a member who is not one', async () => {
    const { sam, mia, agent, conversation } = await samAndMia()
    const payments = await createProject({ name: 'Payments' })
    await joinProjectAs(payments.id, sam.id)
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: `project:${payments.id}` } })
    const { message } = await appendMessage({
      conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', body: { text: 'The refund failed.' }, agentId: agent.id, channelId: channel.id,
    })
    await expect(speakAnswer({ conversationId: conversation.id, messageId: message.id, part: 0 }, ctx(sam))).resolves.toMatchObject({ parts: 1 })
    await expect(speakAnswer({ conversationId: conversation.id, messageId: message.id, part: 0 }, ctx(mia)))
      .rejects.toMatchObject({ statusCode: 404, message: NOT_AN_ANSWER })
    expect(spoken.texts).toEqual(['The refund failed.'])
  })
})
