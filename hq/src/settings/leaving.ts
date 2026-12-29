/**
 * When someone leaves the organisation (adr-0100): three separate acts, each an
 * organisation admin's.
 *
 *  - **Remove** deactivates and deletes nothing. Sign-in is refused from then
 *    on, and every session, pairing token and connection ends; they leave every
 *    project, and the open tasks done on their behalf go where the admin chose
 *    for each project the admin can see, and wait everywhere else; every site ends their conversations, runs and
 *    harness logins (`personLeftOrganisation`), keeping the transcripts, and
 *    their own conversations in hq close the same way: they leave every
 *    conversation other people are in, and only those no other person is in
 *    close, whoever opened them. With no sign-in and no project, none of their model logins is used again.
 *  - **Reactivate** restores the same account. Projects are not restored.
 *  - **Erase**, only after Remove, is `erasePerson.ts`.
 *
 * Remove is never refused for a project it would leave without an admin: the org admin removing them becomes each
 * one's next admin by a take-over, in the same act (`removalHandover.ts`; spaces spec S9d). They leave every space too.
 */
import { HttpError, prisma } from 'wasp/server'
import { MEMBERSHIP_METHODS } from '@agenthix/core'
import { requireRole } from '../server/identity/requireRole'
import { checkNextAdmins, handOnIn, requireEveryProjectHasAnAdmin, type NextAdminChoice } from './removalHandover'
import { notificationsChanged } from '../server/personEvents'
import { partsMayHaveChanged } from '../server/partsChanged'
import { heldInstructionRows, deliverHeldInstructionsTo } from '../sites/heldInstructions'
import { sitesForPerson } from '../sites/membershipEnding'
import { blockTasksForLostAccess } from '../projects/lossOfAccess'
import { openToFilter } from '../projects/openTo'
import { parseDestinationsByProject, type OpenTasksDestination, type ProjectDestination } from '../projects/openTasksDestination'
import { starterLeft } from '../projects/owner/changeOwner'
import { releaseConnectionsOf } from '../projects/holder/assign'
import { withdrawAskedThrough } from '../questions/settle'
import { checkOpenTasksDestination, handOverOpenTasks, openTaskCountsOf } from '../projects/openTaskHandover'
import { sendBackUnseen } from '../questions/unseen'
import { OWN_CONVERSATION_HOMES } from './erasePerson'
import { disconnectPerson } from '../server/roomAccess'
import { lockPeopleOf } from '../org/teams/writeThrough'
import { recordEvent } from '../events/record'
import { personActor } from '../projects/taskActivity'
import { appTickets } from '../relays'
import { onlyTheirs } from '../conversations/members/ownConversations'
import { removePersonEverywhereIn } from '../conversations/members/membership'
import { afterDepartures } from '../conversations/members/departure'
import { syncAdminNotices } from '../notifications/adminNotices'

/** Leaving every conversation takes each one's row lock in turn, inside the removal's one transaction. */
const LEAVING_TIMEOUT_MS = 60_000

type Ctx = { user?: { id: string } | null }

export type RemovePersonArgs = {
  userId: string
  /**
   * Where their open tasks go, for each project they are in where tasks are
   * done on their behalf. Every such open project needs a choice; none is assumed. A closed project's tasks wait.
   */
  openTasks?: ProjectDestination[]
  /**
   * Optional confirmations that the acting org admin becomes the next admin of a project they are the last admin of,
   * which happens for every such project whether confirmed or not. Naming anyone else is refused.
   */
  nextAdmins?: NextAdminChoice[]
}

export type RemovePersonResult = { ok: true; moved: number; waiting: number }

async function requireOtherPerson(context: Ctx, userId: string, what: string) {
  await requireRole(context, 'ADMIN', what)
  if (userId === context.user!.id) throw new HttpError(400, `${what} is not possible for your own account`)
  const person = await prisma.user.findUnique({ where: { id: userId }, select: { deactivatedAt: true, erasedAt: true } })
  if (!person) throw new HttpError(404, 'Person not found')
  return person
}

/**
 * A refused removal names what blocks it and changes nothing, so it is checked
 * before anything is written. A choice is needed for each project the admin can
 * see where tasks are done on the person's behalf; in a private project the
 * admin is not in, which they may not see into, and in a closed one, the tasks wait.
 */
async function plannedDestinations(
  userId: string,
  actorId: string,
  openTasks: ProjectDestination[] | undefined,
): Promise<Map<string, OpenTasksDestination>> {
  let chosen: Map<string, OpenTasksDestination>
  try {
    chosen = parseDestinationsByProject(openTasks)
  } catch (err) {
    throw new HttpError(400, (err as Error).message)
  }
  const memberOf = await prisma.projectMember.findMany({
    where: {
      userId,
      project: { personalOwnerId: null, OR: [openToFilter(actorId), { members: { some: { userId: actorId } } }] },
    },
    select: { project: { select: { id: true, name: true, closedAt: true } } },
  })
  const inProject = new Map(memberOf.map(m => [m.project.id, m.project.name]))
  for (const projectId of chosen.keys()) {
    if (!inProject.has(projectId)) throw new HttpError(400, 'A choice names a project they are not in, or one you cannot see')
  }
  // A closed project's tasks can only wait until it is reopened (spaces spec S18), so nothing is asked about them.
  for (const { project } of memberOf) {
    if (project.closedAt && !chosen.has(project.id)) chosen.set(project.id, { kind: 'wait' })
  }
  const counts = await openTaskCountsOf(userId, [...inProject.keys()])
  const unchosen = [...counts.keys()].filter(id => !chosen.has(id))
  if (unchosen.length > 0) {
    throw new HttpError(400, `Choose where their open tasks go in ${unchosen.map(id => inProject.get(id)).join(', ')}`)
  }
  for (const [projectId, destination] of chosen) await checkOpenTasksDestination(projectId, userId, destination)
  return chosen
}

export const removePerson = async (args: RemovePersonArgs, context: Ctx): Promise<RemovePersonResult> => {
  const person = await requireOtherPerson(context, args.userId, 'Removing a person')
  if (person.deactivatedAt) throw new HttpError(400, 'This person has already left')
  const { userId } = args
  await checkNextAdmins(userId, context.user!.id, args.nextAdmins)
  const destinations = await plannedDestinations(userId, context.user!.id, args.openTasks)

  const instructSites = await sitesForPerson()
  const now = new Date()
  let handedOn: { projectIds: string[]; told: string[] } = { projectIds: [], told: [] }
  const left = await prisma.$transaction(async (tx) => {
    // They leave every conversation other people are in, its admin and space home passing on in this same step
    // (adr-0209); only the conversations nobody else is in close.
    await tx.user.update({ where: { id: userId }, data: { deactivatedAt: now, deactivatedById: context.user!.id } })
    // Wasp's sessions are keyed by the auth row, not the user: every signed-in browser and device ends here.
    await tx.session.deleteMany({ where: { auth: { userId } } })
    await tx.mobileAuthToken.deleteMany({ where: { userId } })
    await tx.personConnection.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } })
    // The org admin takes over each project they were the last admin of, before their memberships end.
    await lockPeopleOf(tx, (await tx.projectMember.findMany({ where: { userId }, select: { projectId: true } })).map(m => m.projectId))
    handedOn = await handOnIn(tx, userId, context.user!.id)
    // Their own project stays theirs, for Reactivate; every other membership ends.
    const theirs = { userId, project: { personalOwnerId: null } }
    const leaves = await tx.projectMember.findMany({ where: theirs, select: { projectId: true } })
    await tx.projectMember.deleteMany({ where: theirs })
    for (const { projectId } of leaves) await recordEvent(tx, projectId, { kind: 'PEOPLE_REMOVED', people: [userId] }, personActor(context.user!.id))
    await requireEveryProjectHasAnAdmin(tx, handedOn.projectIds)
    // They leave every space as they leave every project; their own space stays, as their own project does.
    await tx.spaceMember.deleteMany({ where: { userId } })
    // Out of their teams too, or the next change to a team would write them back into its projects (adr-0103).
    await tx.teamPerson.deleteMany({ where: { userId } })
    // Their Library maintainer role ends with them; the history still names them by id (skills spec part 2).
    await tx.libraryMaintainer.deleteMany({ where: { userId } })
    const changes = await removePersonEverywhereIn(tx, userId)
    // Their own conversations close, as every site closes their chats, and keep what was said: those no other person
    // is in, whoever opened them.
    await tx.conversation.updateMany({
      where: { ...onlyTheirs([userId]), home: { in: OWN_CONVERSATION_HOMES }, status: { not: 'CLOSED' } },
      data: { status: 'CLOSED', closedReason: 'LEFT_ORGANISATION' },
    })
    await tx.heldSiteInstruction.createMany({
      data: heldInstructionRows(instructSites, { method: MEMBERSHIP_METHODS.personLeftOrganisation, params: { userId } }),
    })
    return changes
  }, { timeout: LEAVING_TIMEOUT_MS })
  void deliverHeldInstructionsTo(instructSites)
  if (handedOn.told.length > 0) notificationsChanged(handedOn.told)
  await syncAdminNotices()
  // The org admin may now read more of their conversations' parts.
  if (handedOn.projectIds.length > 0) partsMayHaveChanged([context.user!.id])
  // Their sign-ins are gone; so are the screens they still have open, and every room those were in.
  void disconnectPerson(userId)
  // Their open live apps end at every relay at once.
  appTickets.revoke({ person: userId })
  // Their work in the conversations they left stops, recorded under the admin who removed them; the room sweep asks
  // again for any a site did not take.
  await afterDepartures(left, context.user!.id)

  let moved = 0
  for (const [projectId, destination] of destinations) {
    moved += (await handOverOpenTasks({ projectId, fromUserId: userId, destination, actorId: context.user!.id })).moved
  }
  await releaseConnectionsOf(null, userId)
  await withdrawAskedThrough({ askedByUserId: userId })
  // Everything not handed on waits — in projects they had already left, and in their own — and no run is theirs.
  await starterLeft({ runOnBehalfOfUserId: userId })
  const waiting = await blockTasksForLostAccess({ onBehalfOfUserId: userId }, { stopActiveRuns: false })
  await sendBackUnseen({ forUserId: userId })
  return { ok: true, moved, waiting }
}

export const reactivatePerson = async ({ userId }: { userId: string }, context: Ctx): Promise<{ ok: true }> => {
  const person = await requireOtherPerson(context, userId, 'Reactivating a person')
  if (person.erasedAt) throw new HttpError(400, 'An erased person cannot be reactivated')
  if (!person.deactivatedAt) throw new HttpError(400, 'This person has not left')
  await prisma.user.update({ where: { id: userId }, data: { deactivatedAt: null, deactivatedById: null } })
  await syncAdminNotices()
  return { ok: true }
}
