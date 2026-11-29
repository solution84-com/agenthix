/**
 * Live voice is for one person (the unit's collaboration safeguards, section 8; security rule 24), against the real
 * test database: taking voice with two people is refused, in hq and on the greyed button; adding a person while voice
 * is on ends it, with the same reason for the holder and the record; and no addition, however it falls against voice
 * starting, leaves voice open with two people in the conversation. The speech service and model access are replaced.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createAgent, createConversation, createUserWithRole } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 5).toString('base64')

const between = vi.hoisted(() => ({ take: null as null | (() => Promise<void>) }))

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../coordinator/scheduler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../coordinator/scheduler')>()),
  scheduleConversation: vi.fn(),
  stopRunningTurn: vi.fn(async () => undefined),
}))
vi.mock('../../access/talkingModel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../access/talkingModel')>()),
  resolveTalking: vi.fn(async () => ({ access: null, problem: null, offer: null })),
}))
vi.mock('../../../voice/inworldAdapter', () => ({
  inworldTtsAdapter: {
    async *synthesizeStream(text: string) { yield { audio: Buffer.from(text), wordTiming: { words: [text], wordStartSecs: [0], wordEndSecs: [1] } } },
  },
}))
// What happens between the take committing and the session opening, when a test sets it.
vi.mock('../holder', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../holder')>()
  return {
    ...actual,
    takeVoice: async (conversationId: string, userId: string) => {
      const taken = await actual.takeVoice(conversationId, userId)
      if (between.take) await between.take()
      return taken
    },
  }
})

import { setUpVoiceProviders } from './voiceFixtures'
import { conversationViewFor } from '../../conversationQueries'
import { addConversationMember } from '../../members/operations'
import { addPerson } from '../../members/membership'
import { VOICE_CALL } from '../availability'
import { voicePeopleJoined } from '../peopleJoined'
import { resetVoiceSessions, voiceSession } from '../registry'
import { ENDED, startVoice, VoiceRefused } from '../service'
import { toMessageView } from '../../store/messages'

async function alone(providers = true) {
  if (providers) await setUpVoiceProviders()
  const sam = await createUserWithRole('MEMBER')
  const mia = await createUserWithRole('MEMBER')
  const agent = await createAgent({ name: 'Kernel' })
  const conversation = await createConversation({ openedById: sam.id, agentId: agent.id })
  return { sam, mia, conversation }
}

const as = (user: { id: string }) => ({ user: { id: user.id } }) as Parameters<typeof addConversationMember>[1]
const row = (id: string) => prisma.conversation.findUniqueOrThrow({ where: { id }, select: { voiceHolderId: true } })
const lines = async (conversationId: string) => (await prisma.conversationMessage.findMany({
  where: { conversationId, kind: { in: ['VOICE_STARTED', 'VOICE_ENDED'] } }, orderBy: { seq: 'asc' },
})).map(toMessageView)

beforeEach(() => { resetVoiceSessions(); between.take = null })
afterEach(() => { resetVoiceSessions(); between.take = null })

describe('taking voice with two people in the conversation @SC-2287', () => {
  it('is refused in hq as a voice call, writes no line and holds nothing', async () => {
    const { sam, mia, conversation } = await alone()
    await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
    await expect(startVoice('s1', sam.id, conversation.id)).rejects.toThrow(new VoiceRefused(VOICE_CALL))
    expect((await row(conversation.id)).voiceHolderId).toBeNull()
    expect(voiceSession(conversation.id)).toBeUndefined()
    expect(await lines(conversation.id)).toEqual([])
  })

  it('greys the button with the same words, and frees it once the second person has gone', async () => {
    const { sam, mia, conversation } = await alone()
    expect((await conversationViewFor(conversation.id, sam.id)).voice).toMatchObject({ available: true, unavailableReason: null })
    await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
    expect((await conversationViewFor(conversation.id, sam.id)).voice).toMatchObject({ available: false, unavailableReason: VOICE_CALL })
    await prisma.conversationMember.deleteMany({ where: { conversationId: conversation.id, personId: mia.id } })
    expect((await conversationViewFor(conversation.id, sam.id)).voice.available).toBe(true)
  })

  it('counts agents for nothing: one person with several agents takes voice', async () => {
    const { sam, conversation } = await alone()
    const other = await createAgent({ name: 'Ledger' })
    await prisma.conversationMember.create({ data: { conversationId: conversation.id, agentId: other.id, role: 'MEMBER', addedById: sam.id } })
    await startVoice('s1', sam.id, conversation.id)
    expect((await row(conversation.id)).voiceHolderId).toBe(sam.id)
  })
})

describe('a person added while voice is on', () => {
  it('ends voice; the holder and the record are given the same reason', async () => {
    const { sam, mia, conversation } = await alone()
    await startVoice('s1', sam.id, conversation.id)
    expect(voiceSession(conversation.id)).toBeDefined()
    await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
    expect(voiceSession(conversation.id)).toBeUndefined()
    expect((await row(conversation.id)).voiceHolderId).toBeNull()
    const ended = (await lines(conversation.id)).at(-1)!
    expect(ended.kind).toBe('VOICE_ENDED')
    expect((ended.body as { reason?: string }).reason).toBe(ENDED.peopleJoined)
    expect(ENDED.peopleJoined).toContain(VOICE_CALL)
  })

  it('added after the take and before the session opened, which no session was there to end: voice still ends', async () => {
    const { sam, mia, conversation } = await alone()
    between.take = async () => {
      between.take = null
      await addPerson(conversation.id, sam.id, mia.id)
      await voicePeopleJoined(conversation.id)
    }
    await startVoice('s1', sam.id, conversation.id)
    expect(voiceSession(conversation.id)).toBeUndefined()
    expect((await row(conversation.id)).voiceHolderId).toBeNull()
    expect((await lines(conversation.id)).map(l => l.kind)).toEqual(['VOICE_STARTED', 'VOICE_ENDED'])
  })

  it('raced against voice starting, again and again: never voice open with two people in the conversation', async () => {
    await setUpVoiceProviders()
    for (let i = 0; i < 8; i++) {
      const { sam, mia, conversation } = await alone(false)
      const started = startVoice('s1', sam.id, conversation.id).catch((e: unknown) => e)
      const added = addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      const [refused] = await Promise.all([started, added])
      if (refused !== undefined) expect(refused).toEqual(new VoiceRefused(VOICE_CALL))
      expect(voiceSession(conversation.id)).toBeUndefined()
      expect((await row(conversation.id)).voiceHolderId).toBeNull()
      resetVoiceSessions()
    }
  })
})
