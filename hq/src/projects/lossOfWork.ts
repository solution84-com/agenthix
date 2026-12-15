/**
 * What ends with a person's work in a project (adr-0231; access.md A6), in one place for every way it ends: removed,
 * leaving, made a Viewer or a Planner, by an admin, through a team or on leaving one. A person who stays to see the
 * tasks loses here exactly what someone removed does:
 *
 * - their home on each site holding one there is deleted (`memberLeftProject`);
 * - the project's conversations nobody else is in close, and what waits in them is declined;
 * - their open live apps end at every relay;
 * - their open screens leave the rooms that carry the work, and voice of theirs there ends.
 *
 * Where their open tasks go is the caller's (`openTaskHandover.ts`), since only someone removed is asked about it.
 */
import type { Prisma } from '@prisma/client'
import { MEMBERSHIP_METHODS, roleWorks, type ProjectRole } from '@agenthix/core'
import { closeProjectConversations, declineWaitingInProject } from '../conversations/closing'
import { appTickets } from '../relays'
import { leaveRoomsNoLongerAllowed } from '../server/roomAccess'
import { deliverHeldInstructionsTo, heldInstructionRows } from '../sites/heldInstructions'

/** Whether a change of role takes the project's work from someone who had it, whether or not they stay. */
export function losesTheWork(before: ProjectRole | null, after: ProjectRole | null): boolean {
  return roleWorks(before) && !roleWorks(after)
}

/** A person whose work in a project ends, and the sites holding their home there, read before the change (`membershipEnding.ts`). */
export type WorkEnding = { userId: string; siteIds: string[] }

/** The part that commits with the change itself. */
export async function endWorkIn(tx: Prisma.TransactionClient, projectId: string, ending: WorkEnding[]): Promise<void> {
  if (ending.length === 0) return
  const held = ending.flatMap(({ userId, siteIds }) =>
    heldInstructionRows(siteIds, { method: MEMBERSHIP_METHODS.memberLeftProject, params: { userId, projectId } }))
  if (held.length > 0) await tx.heldSiteInstruction.createMany({ data: held })
  await closeProjectConversations(tx, projectId, 'LEFT_PROJECT', ending.map(e => e.userId))
}

/**
 * Once the change has committed. A caller need not wait for it: the change stands, a new stream or join is refused
 * from here on anyway, and a site that is slow or down gets the held instruction when it next connects.
 */
export async function afterWorkEnded(projectId: string, ending: WorkEnding[]): Promise<void> {
  if (ending.length === 0) return
  for (const { userId } of ending) appTickets.revoke({ person: userId })
  void leaveRoomsNoLongerAllowed(ending.map(e => e.userId))
  await deliverHeldInstructionsTo(ending.flatMap(e => e.siteIds))
  await declineWaitingInProject(projectId)
}
