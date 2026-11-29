/**
 * Hearing an answer read aloud: the speaker under an agent's answer reads it in the agent's voice, through the text
 * to speech provider voice in a conversation uses (`agentVoice`), costed to the conversation's place like voice. The
 * answer is read as voice reads a reply (`speechUnits`: markup stripped, code blocks and tables skipped), cut into
 * parts of whole sentences the provider takes in one call; the screen asks for them one after another. Anyone who can
 * read an answer can hear it, in the main conversation or a channel (the unit's collaboration safeguards, section 8):
 * the audio is the result of the presser's own call, sent to nobody else and never stored. A reader with the home's
 * own authority hears it on the home's speech access; any other reader on their own, so it costs the home nothing.
 * The speaker is shown only where text to speech works for its agent.
 */
import { HttpError, prisma } from 'wasp/server'
import { actsInHome, maySeeRecord } from '../members/reading'
import type { ConversationHomeRef } from '../contract'
import { requireConversationReader } from '../readingRule'
import { toMessageView } from '../store/messages'
import { ownSpeechScope, scopeOfConversation } from '../../voice/speechScope'
import { inworldTtsAdapter } from '../../voice/inworldAdapter'
import { failureKind } from '../../voice/speechAccess'
import { reportCall } from '../../routing/resolver'
import { recordTts } from '../../billing/sources/voice'
import { agentVoice, type AgentVoice } from './speech'
import { speechUnits } from './speechUnits'
import { demoOn } from '../../demo/demoMode'

/** The most characters one call to the provider is given. */
export const LISTEN_PART_CHARS = 900

/** An answer's spoken words in parts of whole sentences, each at most `LISTEN_PART_CHARS` (a longer sentence by words). */
export function listenParts(text: string, max = LISTEN_PART_CHARS): string[] {
  const parts: string[] = []
  let part = ''
  const add = (piece: string) => {
    if (part && part.length + 1 + piece.length > max) { parts.push(part); part = '' }
    part = part ? `${part} ${piece}` : piece
  }
  for (const { text: sentence } of speechUnits(text, true)) {
    if (sentence.length <= max) { add(sentence); continue }
    for (const word of sentence.split(' ')) add(word.slice(0, max))
  }
  if (part) parts.push(part)
  return parts
}

export type ReplyVoiceView = { available: boolean }
export type SpeakAnswerArgs = { conversationId: string; messageId: string; part: number }
export type SpeakAnswerResult = { audio: string; parts: number }

export interface ListenDeps {
  reader(conversationId: string, userId: string): Promise<ConversationHomeRef>
  /** The words of an agent's answer in the conversation, as this person may read it; null when the message is not one they see. */
  answer(conversationId: string, messageId: string, userId: string): Promise<{ text: string; agentId: string | null } | null>
  voice(agentId: string, ref: ConversationHomeRef, userId: string): Promise<{ voice: AgentVoice } | { reason: string }>
  synthesize(text: string, voice: AgentVoice): Promise<Buffer>
  /** What the call came to, for the provider's health, and its characters for the ledger. */
  spent(voice: AgentVoice, characters: number, conversationId: string): void
  failed(voice: AgentVoice, message: string): void
}

export const NOT_AN_ANSWER = 'That message is not an answer in this conversation, so it cannot be read aloud. Nothing was changed.'
export const DEMO_NO_READ_ALOUD = "The demo can't read answers aloud. Nothing was changed."
export const COULD_NOT_READ = 'The text to speech provider did not answer, so the answer was not read aloud. Try again in a moment.'

export function createListen(deps: ListenDeps) {
  return {
    async available(conversationId: string, userId: string): Promise<ReplyVoiceView> {
      if (demoOn()) return { available: false }
      const ref = await deps.reader(conversationId, userId)
      if (!ref.agentId) return { available: false }
      return { available: 'voice' in (await deps.voice(ref.agentId, ref, userId)) }
    },
    async speak(args: SpeakAnswerArgs, userId: string): Promise<SpeakAnswerResult> {
      if (demoOn()) throw new HttpError(403, DEMO_NO_READ_ALOUD)
      const ref = await deps.reader(args.conversationId, userId)
      const answer = typeof args.messageId === 'string' ? await deps.answer(ref.id, args.messageId, userId) : null
      if (!answer) throw new HttpError(404, NOT_AN_ANSWER)
      const parts = listenParts(answer.text)
      const index = args.part
      if (!Number.isInteger(index) || index < 0 || index >= parts.length) throw new HttpError(400, 'That part of the answer does not exist. Nothing was changed.')
      const agentId = answer.agentId ?? ref.agentId
      const spoken = agentId ? await deps.voice(agentId, ref, userId) : { reason: 'This answer has no agent to read it in its voice.' }
      if (!('voice' in spoken)) throw new HttpError(503, spoken.reason)
      const text = parts[index]!
      try {
        const audio = await deps.synthesize(text, spoken.voice)
        deps.spent(spoken.voice, text.length, ref.id)
        return { audio: audio.toString('base64'), parts: parts.length }
      } catch (err) {
        deps.failed(spoken.voice, err instanceof Error ? err.message : String(err))
        throw new HttpError(502, COULD_NOT_READ)
      }
    },
  }
}

/** The live `answer`: the one reading rule, wherever the answer is. */
export const readAnswer: ListenDeps['answer'] = async (conversationId, messageId, userId) => {
  const row = await prisma.conversationMessage.findFirst({ where: { id: messageId, conversationId, role: 'AGENT', kind: { in: ['TEXT', 'FAILED'] } } })
  // The one reading rule: an answer this person may not see is not read aloud to them.
  if (!row || !(await maySeeRecord(conversationId, row, userId))) return null
  const view = toMessageView(row)
  const text = view.kind === 'TEXT' ? view.body.text : view.kind === 'FAILED' ? view.body.partialText ?? '' : ''
  return text.trim() ? { text, agentId: view.agentId } : null
}

/**
 * The voice an answer is read in for this reader: on the home's speech access for a reader with the home's own
 * authority; otherwise on the reader's own, as speech used outside any conversation is (`speechScope.ts`), so reading
 * aloud never spends the home's.
 */
export const readAloudVoice: ListenDeps['voice'] = async (agentId, ref, userId) =>
  agentVoice(agentId, (await actsInHome(ref, userId)) ? await scopeOfConversation(ref, userId) : ownSpeechScope(userId))

const listen = createListen({
  reader: requireConversationReader,
  answer: readAnswer,
  voice: readAloudVoice,
  synthesize: (text, voice) => inworldTtsAdapter.synthesize(text, { apiKey: voice.apiKey, voiceId: voice.voiceId, model: voice.model }),
  spent(voice, characters, conversationId) {
    reportCall(voice.providerId, null)
    if (voice.costed) recordTts(voice.costed, characters, { conversationId })
  },
  failed: (voice, message) => reportCall(voice.providerId, failureKind(null, message), message.slice(0, 200)),
})

type Ctx = { user?: { id: string } | null }

function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

/** Whether the speaker shows under this conversation's answers: text to speech works for its agent. */
export const getReplyVoice = async (args: { conversationId: string }, context: Ctx): Promise<ReplyVoiceView> =>
  listen.available(args?.conversationId, userOf(context))

/** One part of an answer, read aloud in the agent's voice, as base64 audio, and how many parts the answer has. */
export const speakAnswer = async (args: SpeakAnswerArgs, context: Ctx): Promise<SpeakAnswerResult> =>
  listen.speak(args, userOf(context))
