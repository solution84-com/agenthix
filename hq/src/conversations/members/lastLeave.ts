/**
 * The last person leaving a conversation deletes it (the unit's collaboration members spec, *Leaving or being
 * removed*), after the usual confirmation: the client asks with `deleteIfLast`, which the Members screen sends only once
 * the person confirmed (`ConversationMembersView.leavingDeletes`). Without it, their leave is refused as before.
 *
 * "The last person" is `departureOf`'s: nobody still in the organisation would stay. Being the last person is the
 * authority to delete, whatever their role: an admin row left by someone who has since left the organisation does not
 * stop them. The delete is `deleteConversation`'s own (work/deleting.ts): work stopped and worker sessions ended on
 * their sites first, so a site that cannot be reached refuses it and leaves everything, their member row included,
 * as it was. Only that person can make anyone else a member again before the delete, so nothing races it.
 *
 * Removing a person from the organisation never comes here: it never deletes (membership.ts `departFrom`).
 */
import { HttpError, prisma } from 'wasp/server'
import { CONVERSATION_NOT_FOUND } from '../readingRule'
import { deleteConversationNow } from '../work/deleting'
import { memberFact } from './membership'
import { MEMBER_REFUSALS, departureOf } from './roles'
import type { MembershipChange } from '@agenthix/core'

/** Whether this person is the last one in the conversation now (one that can change its members: not a task's, not closed). */
export async function isLastPerson(conversationId: string, personId: string): Promise<boolean> {
  const row = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: {
      home: true, openedById: true, status: true,
      members: { select: { id: true, personId: true, agentId: true, role: true, joinedAt: true, person: { select: { deactivatedAt: true } } } },
    },
  })
  if (!row) throw new HttpError(404, CONVERSATION_NOT_FOUND)
  if (row.home === 'TASK') throw new HttpError(409, MEMBER_REFUSALS.derived)
  if (row.status === 'CLOSED') throw new HttpError(409, MEMBER_REFUSALS.closed)
  const departure = departureOf(row.members.map(memberFact), personId, { spaceOf: row.home === 'PERSON' ? row.openedById : null })
  return departure?.lastPerson ?? false
}

/** The last person leaves, and with them the conversation goes. */
export async function leaveAsLastPerson(conversationId: string, personId: string): Promise<MembershipChange> {
  await deleteConversationNow(conversationId, personId)
  return { conversationId, affected: [personId], promotedPersonId: null, homePassedTo: null, deleted: true }
}
