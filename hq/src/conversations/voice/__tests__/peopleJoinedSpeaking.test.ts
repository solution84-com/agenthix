/**
 * A person added while a turn is being spoken (collaboration safeguards, section 8; security rule 24): voice ends at
 * once through the registry's own session, and nothing more of the turn reaches the holder: no sentence still to come,
 * and none whose speech was in flight. The turn finishes as text.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {} }))
vi.mock('../service', () => ({ ENDED: { peopleJoined: 'p' }, endVoice: vi.fn() }))

import { CONVERSATION_VOICE_SOCKET as V } from '../../../shared/conversations/voice'
import { voicePeopleJoined } from '../peopleJoined'
import { closeVoiceSession, openVoiceSession, resetVoiceSessions, voiceSession } from '../registry'
import type { VoiceSessionDeps } from '../session'

describe('a person added while a turn is being spoken', () => {
  it('ends voice, and nothing more of the turn is sent to the holder', async () => {
    resetVoiceSessions()
    let release!: () => void
    const gate = new Promise<void>(r => { release = r })
    const sent: string[] = []
    const deps: VoiceSessionDeps = {
      async *synthesize(text: string) {
        await gate
        yield { audio: Buffer.from(text), wordTiming: { words: [text], wordStartSecs: [0], wordEndSecs: [1] } }
      },
      toHolder: (event) => { sent.push(event) },
      speechFailed: vi.fn(),
      now: () => 0,
    }
    const session = openVoiceSession('c1', 'sam', 's1', deps)
    const speech = session.speechFor('t1')
    speech.text('The refund failed. The card ')
    expect(sent).toEqual([])

    await voicePeopleJoined('c1', {
      holderOf: id => voiceSession(id)?.holderId ?? null,
      endVoice: async id => { closeVoiceSession(id) },
      clearRecap: async () => undefined,
    })
    expect(voiceSession('c1')).toBeUndefined()

    release()
    speech.text('The refund failed. The card expired. Try another card.')
    expect(speech.end('COMPLETED', 'The refund failed. The card expired. Try another card.')).toEqual({
      text: 'The refund failed. The card expired. Try another card.', interrupted: false,
    })
    await new Promise(r => setTimeout(r, 0))
    expect(sent.filter(e => e === V.sentence || e === V.audio)).toEqual([])
    resetVoiceSessions()
  })
})
