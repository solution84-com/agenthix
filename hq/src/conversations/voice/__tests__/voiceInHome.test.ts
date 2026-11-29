/**
 * Voice is spoken and heard on the home's speech access (adr-0208; the unit's collaboration spec, section 3): a
 * member who cannot act in the home may speak in the conversation by text, answered in their own space, but gets no
 * live voice there. Dictation and Read aloud work in every conversation (collaboration safeguards, section 8): such a
 * member's speech token and read-aloud voice are on their own speech access, never the home's.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  actsIn: true,
  people: 1,
  accessState: vi.fn(async () => { throw new Error('reached the next step') }),
  hearingWays: vi.fn(async () => ({ ok: false as const, reason: 'reached the next step' })),
}))
vi.mock('../../readingRule', async importOriginal => ({
  ...(await importOriginal<typeof import('../../readingRule')>()),
  requireConversationSpeaker: vi.fn(async () => ({ id: 'c1', home: 'PROJECT', projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'a1' })),
}))
vi.mock('../../members/reading', async importOriginal => ({
  ...(await importOriginal<typeof import('../../members/reading')>()),
  actsInHome: vi.fn(async () => h.actsIn),
}))
vi.mock('wasp/server', async importOriginal => ({
  ...(await importOriginal<typeof import('wasp/server')>()),
  prisma: {
    conversation: {
      findUniqueOrThrow: vi.fn(async () => ({ id: 'c1', voiceHolderId: null })),
      findUnique: vi.fn(async () => ({ home: 'PROJECT', projectId: 'storefront', taskId: null })),
    },
    conversationMember: { count: vi.fn(async () => h.people) },
  },
}))
vi.mock('../../../voice/speechScope', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../voice/speechScope')>()),
  scopeOfConversation: vi.fn(async () => ({ userId: 'leo', conversationId: 'c1' })),
}))
vi.mock('../../conversationQueries', () => ({ accessState: h.accessState }))
vi.mock('../speech', async importOriginal => ({ ...(await importOriginal<typeof import('../speech')>()), agentVoice: vi.fn() }))
vi.mock('../../../voice/hearingAccess', () => ({ hearingWays: h.hearingWays, hearsOf: () => [] }))

import { speakingRefusal, startVoice, VoiceRefused } from '../service'
import { readAloudVoice } from '../listen'
import { agentVoice } from '../speech'
import { NOT_VOICED_HERE } from '../homeVoice'
import { VOICE_CALL } from '../availability'
import { getSpeechToken } from '../../../voice/speechTokenAction'

const asLeo = { user: { id: 'leo' } } as Parameters<typeof getSpeechToken>[1]

beforeEach(() => {
  vi.clearAllMocks()
  h.actsIn = true
  h.people = 1
})

it('says dictation and Read aloud still work', () => {
  expect(NOT_VOICED_HERE).toContain('Dictation and Read aloud still work.')
})

describe('live voice', () => {
  it('is refused to a member who cannot act in the home, before anything else', async () => {
    h.actsIn = false
    const refused = await startVoice('s1', 'leo', 'c1').then(() => null, (e: unknown) => e)
    expect(refused).toBeInstanceOf(VoiceRefused)
    expect((refused as Error).message).toBe(NOT_VOICED_HERE)
    expect(h.accessState).not.toHaveBeenCalled()
  })

  it('goes on to its next check for a member who can', async () => {
    await expect(startVoice('s1', 'sam', 'c1')).rejects.toThrow('reached the next step')
    expect(h.accessState).toHaveBeenCalled()
  })
})

describe('a speech token for a conversation (dictation)', () => {
  it('is given to a member who cannot act in the home on their own speech access, never the home\'s', async () => {
    h.actsIn = false
    await expect(getSpeechToken({ conversationId: 'c1' }, asLeo)).rejects.toMatchObject({ statusCode: 503 })
    expect(h.hearingWays).toHaveBeenCalledWith(undefined, { userId: 'leo' }, [])
  })

  it('is on the home\'s speech access for a member who can act in it', async () => {
    await expect(getSpeechToken({ conversationId: 'c1' }, asLeo)).rejects.toMatchObject({ statusCode: 503 })
    expect(h.hearingWays).toHaveBeenCalledWith(undefined, { userId: 'leo', conversationId: 'c1' }, [])
  })

  it('goes on to the ways of hearing for a member who can, and for no conversation at all', async () => {
    await expect(getSpeechToken({ conversationId: 'c1' }, asLeo)).rejects.toMatchObject({ statusCode: 503 })
    h.actsIn = false
    await expect(getSpeechToken({}, asLeo)).rejects.toMatchObject({ statusCode: 503 })
    expect(h.hearingWays).toHaveBeenCalledTimes(2)
  })
})

describe('voice already held', () => {
  it('is no longer held once another person is in the conversation (security rule 24)', async () => {
    h.people = 2
    expect(await speakingRefusal('c1', 'sam')).toBe(VOICE_CALL)
  })

  it('is no longer held by a member who has lost what lets them act in the home, and still by one who has not', async () => {
    expect(await speakingRefusal('c1', 'sam')).toBeNull()
    h.actsIn = false
    expect(await speakingRefusal('c1', 'leo')).toBe(NOT_VOICED_HERE)
  })
})

describe('the voice an answer is read aloud in', () => {
  it('is the home\'s for a reader who can act in it, and the reader\'s own for anyone else', async () => {
    vi.mocked(agentVoice).mockResolvedValue({ reason: 'stub' })
    await readAloudVoice('a1', { id: 'c1', home: 'PROJECT', projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'a1' }, 'sam')
    expect(agentVoice).toHaveBeenLastCalledWith('a1', { userId: 'leo', conversationId: 'c1' })
    h.actsIn = false
    await readAloudVoice('a1', { id: 'c1', home: 'PROJECT', projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'a1' }, 'leo')
    expect(agentVoice).toHaveBeenLastCalledWith('a1', { userId: 'leo' })
  })
})
