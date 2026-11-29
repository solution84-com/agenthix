/**
 * People joined a conversation (the unit's collaboration safeguards, sections 4 and 8; security rule 24): live voice is
 * for one person, so voice held now ends, with the same reason the button then gives, and the holder is told it. The
 * voice recap is one unlabelled text written while one person read the main conversation, so it is cleared: it is never
 * read by whoever is left alone in it later.
 *
 * Called once the addition has committed. Voice taken before it is open in the registry by then, or its own start reads
 * the people again once open and ends it (service.ts `startVoice`); voice taken after it is refused (holder.ts).
 * Never throws: the change of membership stands.
 */
import { prisma } from 'wasp/server'
import { Logger } from '../../server/utils/logger'
import { ENDED, endVoice } from './service'
import { voiceSession } from './registry'

const logger = new Logger('Voice')

export interface PeopleJoinedDeps {
  clearRecap(conversationId: string): Promise<void>
  holderOf(conversationId: string): string | null
  endVoice(conversationId: string, holderId: string): Promise<void>
}

export const livePeopleJoinedDeps: PeopleJoinedDeps = {
  clearRecap: async conversationId => { await prisma.conversation.updateMany({ where: { id: conversationId }, data: { voiceRecap: null } }) },
  holderOf: conversationId => voiceSession(conversationId)?.holderId ?? null,
  endVoice: (conversationId, holderId) => endVoice(conversationId, holderId, ENDED.peopleJoined, ENDED.peopleJoined),
}

export async function voicePeopleJoined(conversationId: string, deps: PeopleJoinedDeps = livePeopleJoinedDeps): Promise<void> {
  const holderId = deps.holderOf(conversationId)
  try {
    if (holderId) await deps.endVoice(conversationId, holderId)
  } catch (err) {
    logger.warn(`voice in ${conversationId} did not end when people joined: ${err instanceof Error ? err.message : String(err)}`)
  }
  try {
    await deps.clearRecap(conversationId)
  } catch (err) {
    logger.warn(`the voice recap of ${conversationId} was not cleared when people joined: ${err instanceof Error ? err.message : String(err)}`)
  }
}
