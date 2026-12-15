/**
 * Live voice in a task's conversation (the unit's collaboration safeguards, section 8; security rule 24), against the
 * real test database. A task's conversation has no members of its own: the people who may read it are those who may
 * read its project, by the thread's own reading rule. Voice is taken while one person may read it, refused while more
 * may, and ends at the holder's next action, or at the sweep, once a second joins the project. Dictation and Read
 * aloud stay. The speech services are replaced.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createAgent, createConversation, createProject, createTestTask, createUserWithRole, joinProjectAs } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 5).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../coordinator/scheduler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../coordinator/scheduler')>()),
  scheduleConversation: vi.fn(),
}))
vi.mock('../../access/talkingModel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../access/talkingModel')>()),
  resolveTalking: vi.fn(async () => ({ access: null, problem: null, offer: null })),
}))
vi.mock('../../../voice/inworldAdapter', () => ({
  inworldTtsAdapter: {
    async *synthesizeStream(text: string) { yield { audio: Buffer.from(text), wordTiming: { words: [text], wordStartSecs: [0], wordEndSecs: [1] } } },
    synthesize: async () => Buffer.from('sound'),
  },
}))

import { setUpVoiceProviders } from './voiceFixtures'
import { conversationViewFor } from '../../conversationQueries'
import { appendMessage } from '../../store/messages'
import { getSpeechToken } from '../../../voice/speechTokenAction'
import { VOICE_CALL } from '../availability'
import { speakAnswer } from '../listen'
import { resetVoiceSessions, voiceSession } from '../registry'
import { ENDED, endVoiceNoLongerAllowed, inviteVoice, startVoice, VoiceRefused } from '../service'

const ctx = (user: { id: string }) => ({ user, entities: {} }) as any
const originalFetch = global.fetch

async function taskThread() {
  await setUpVoiceProviders()
  const sam = await createUserWithRole('MEMBER')
  const project = await createProject({ name: 'Storefront' })
  await joinProjectAs(project.id, sam.id)
  const developer = await createAgent({ name: 'Developer' })
  const task = await createTestTask({ data: { title: 'Fix the resize step', projectId: project.id, number: 7, assignedAgentId: developer.id, onBehalfOfUserId: sam.id } })
  const conversation = await createConversation({ home: 'TASK', taskId: task.id, projectId: project.id, openedById: sam.id, agentId: null })
  return { sam, project, developer, conversation }
}

const holder = async (id: string) => (await prisma.conversation.findUniqueOrThrow({ where: { id }, select: { voiceHolderId: true } })).voiceHolderId

beforeEach(() => {
  resetVoiceSessions()
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ token: 't', expires_in_seconds: 600 }) }) as any
})
afterEach(() => { resetVoiceSessions(); global.fetch = originalFetch })

describe('live voice in a task\'s conversation', () => {
  it('is taken while one person may read the project', async () => {
    const { sam, conversation } = await taskThread()
    expect((await conversationViewFor(conversation.id, sam.id)).voice.available).toBe(true)
    await startVoice('s1', sam.id, conversation.id)
    expect(await holder(conversation.id)).toBe(sam.id)
  })

  it("is refused while two may, with the same words on the button; a Viewer, who can't read it, isn't counted", async () => {
    const { sam, project, conversation } = await taskThread()
    const mia = await createUserWithRole('MEMBER')
    await joinProjectAs(project.id, (await createUserWithRole('MEMBER')).id, 'VIEWER')
    expect((await conversationViewFor(conversation.id, sam.id)).voice.available).toBe(true)
    await joinProjectAs(project.id, mia.id, 'MEMBER')
    expect((await conversationViewFor(conversation.id, sam.id)).voice).toMatchObject({ available: false, unavailableReason: VOICE_CALL })
    await expect(startVoice('s1', sam.id, conversation.id)).rejects.toThrow(new VoiceRefused(VOICE_CALL))
    expect(await holder(conversation.id)).toBeNull()
  })

  it('ends at the holder\'s next action once a second person joins the project', async () => {
    const { sam, project, conversation } = await taskThread()
    await startVoice('s1', sam.id, conversation.id)
    await joinProjectAs(project.id, (await createUserWithRole('MEMBER')).id)
    await expect(inviteVoice('s1', sam.id, conversation.id, 'u1')).rejects.toThrow(new VoiceRefused(`${ENDED.peopleJoined} Nothing was changed.`))
    expect(voiceSession(conversation.id)).toBeUndefined()
    expect(await holder(conversation.id)).toBeNull()
  })

  it('ends at the sweep once a second person joins the project', async () => {
    const { sam, project, conversation } = await taskThread()
    await startVoice('s1', sam.id, conversation.id)
    await joinProjectAs(project.id, (await createUserWithRole('MEMBER')).id)
    await endVoiceNoLongerAllowed()
    expect(voiceSession(conversation.id)).toBeUndefined()
    expect(await holder(conversation.id)).toBeNull()
  })
})

describe('dictation and Read aloud in a task\'s conversation of two people', () => {
  it('are still given', async () => {
    const { sam, project, developer, conversation } = await taskThread()
    await joinProjectAs(project.id, (await createUserWithRole('MEMBER')).id)
    await expect(getSpeechToken({ conversationId: conversation.id }, ctx(sam))).resolves.toMatchObject({ token: 't' })
    const { message } = await appendMessage({ conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', body: { text: 'On it.' }, agentId: developer.id })
    await expect(speakAnswer({ conversationId: conversation.id, messageId: message.id, part: 0 }, ctx(sam))).resolves.toMatchObject({ parts: 1 })
  })
})
