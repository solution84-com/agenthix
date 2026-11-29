/**
 * The voice recap when access changes (the unit's collaboration safeguards, section 8; security rules 13 and 24): the
 * recap is one unlabelled text written while one person read the conversation, and may summarise a place's result.
 * When a change may end someone's access, the recap of every conversation they are in is cleared, so it is never read
 * to them, or to the light model for them, once they can no longer access what it was drawn from. A recap cleared for
 * a change that ended nothing is only written again after the next reply.
 */
import { prisma } from 'wasp/server'

/** Clears the voice recap of the conversations these people are in; how many were cleared. */
export async function forgetVoiceRecapsOf(personIds: readonly string[]): Promise<number> {
  if (personIds.length === 0) return 0
  const { count } = await prisma.conversation.updateMany({
    where: { voiceRecap: { not: null }, members: { some: { personId: { in: [...personIds] } } } },
    data: { voiceRecap: null },
  })
  return count
}
