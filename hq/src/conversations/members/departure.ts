/**
 * What follows a person going from a conversation, once the change has committed (collaboration, section 8;
 * safeguards, sections 5 and 6): its running turn streams nothing more to them and their sockets leave its room, at
 * once; a reply being written for them stops; then their work in it stops, recorded under whoever made the change.
 * Never throws: the change stands, and the room sweep asks again for anything missed.
 */
import { prisma } from 'wasp/server'
import { leaveRoomsNoLongerAllowed } from '../../server/roomAccess'
import { stopRunningTurn } from '../coordinator/scheduler'
import { recheckTurnAudiences } from '../coordinator/entitledEmit'
import { stopDepartedWork } from '../work/stopping'
import type { MembershipChange } from './membership'
import { Logger } from '../../server/utils/logger'

const logger = new Logger('ConversationDeparture')

/** After people went from these conversations: `byUserId` is who the stops are recorded under (null: each person themselves). */
export async function afterDepartures(changes: readonly MembershipChange[], byUserId: string | null): Promise<void> {
  const people = new Set(changes.flatMap(change => change.affected))
  if (people.size === 0) return
  for (const change of changes) {
    try {
      await recheckTurnAudiences(change.affected, { conversationId: change.conversationId, userIds: change.affected })
    } catch (err) {
      logger.warn(`the running turn of ${change.conversationId} not checked again: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  await leaveRoomsNoLongerAllowed(people, { stopWork: false })
  for (const change of changes) await stopReplyFor(change.conversationId, change.affected)
  for (const change of changes) {
    for (const personId of change.affected) await stopDepartedWork(change.conversationId, personId, byUserId ?? personId)
  }
}

/** The conversation's running turn stops when it answers one of these people: it does nothing more for them (rule 22). */
async function stopReplyFor(conversationId: string, people: readonly string[]): Promise<void> {
  try {
    const row = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { activeTurnId: true } })
    if (!row?.activeTurnId) return
    const turn = await prisma.inferenceTurn.findUnique({ where: { id: row.activeTurnId }, select: { actingUserId: true } })
    if (turn?.actingUserId && people.includes(turn.actingUserId)) await stopRunningTurn(conversationId, 'stop')
  } catch (err) {
    logger.warn(`the reply being written in ${conversationId} not stopped: ${err instanceof Error ? err.message : String(err)}`)
  }
}
