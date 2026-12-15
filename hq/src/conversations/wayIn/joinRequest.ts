/**
 * Who may still read a request to add an agent to a project, sent to its admins as a notification
 * (`operations.ts`): whoever may answer it now. Someone who was an admin there and is no longer reads it no more.
 */
import { HttpError, prisma } from 'wasp/server'
import { requireMayAssignAgents } from '../../projects/membership'
import { openJson } from '../sealing'
import { storedWayInOf } from './card'

const PREFIX = 'agent-join:'

/** What the notification is about: its card, so every admin's copy is handled together. */
export const joinRequestSubject = (cardId: string) => `${PREFIX}${cardId}`

export async function mayAnswerJoinRequest(subjectKey: string | null, userId: string): Promise<boolean> {
  if (!subjectKey?.startsWith(PREFIX)) return false
  const row = await prisma.conversationMessage.findUnique({ where: { id: subjectKey.slice(PREFIX.length) }, select: { body: true } })
  const wayIn = row && storedWayInOf(openJson<Record<string, unknown>>(row.body))
  if (!wayIn) return false
  try {
    await requireMayAssignAgents(wayIn.projectId, userId)
    return true
  } catch (err) {
    if (err instanceof HttpError) return false
    throw err
  }
}
