/**
 * A project's members are people (ADR-0062), and the member list is everyone
 * who reads it (adr-0099); its Viewers see its tasks and have none of its work (adr-0231). Its admins change its people, and so do the
 * organisation's admins in any project they can see (`mayManageProjectPeople`).
 * Nobody joins a project by themselves (adr-0232). Anyone may leave one, unless
 * they are its last admin.
 *
 * Setting the access level is the project admin's alone: it decides who can see
 * the project, and an org admin opening a private one quietly is exactly what
 * spec §6.4 refuses.
 *
 * A project's teams write their people in as members too (adr-0103). Everything
 * here changes a person's membership in their own right: someone there only
 * through a team is changed through the team, and someone there both ways who
 * stops being a member in their own right stays, with the team's role.
 */
import { HttpError, prisma } from 'wasp/server'
import type { ProjectAccessLevel } from '@agenthix/core'
import { isOrgAdmin, isProjectVisibleTo, mayManageProjectPeople, requireMayManageProjectPeople, requireProjectAdmin, type ProjectRole } from './membership'
import { sitesForMemberInProject } from '../sites/membershipEnding'
import { refuseOnPersonalProject } from './personalProject'
import { isActivePerson } from '../server/identity/people'
import { parseOpenTasksDestination, type OpenTasksDestination } from './openTasksDestination'
import { checkOpenTasksDestination, handOverOpenTasks } from './openTaskHandover'
import type { Prisma } from '@prisma/client'
import { lockPeopleOf, writePerson } from '../org/teams/writeThrough'
import { refuseRaisingOneself } from './ownRole'
import { personRow, PROJECT_ROLES } from '../org/teams/teamRoles'
import { afterWorkEnded, endWorkIn, losesTheWork, type WorkEnding } from './lossOfWork'
import { leaveRoomsNoLongerAllowed } from '../server/roomAccess'
import { sendBackUnseen } from '../questions/unseen'
import { partsMayHaveChanged } from '../server/partsChanged'
import { requireId } from './requireId'
import { recordEvent } from '../events/record'
import { personActor } from './taskActivity'
import { refuseWhenClosed } from './closedProject'

const ACCESS_LEVELS: readonly string[] = ['OPEN', 'SPACE', 'PRIVATE'] satisfies readonly ProjectAccessLevel[]

function requireProjectRole(role: unknown): void {
  if (typeof role !== 'string' || !(PROJECT_ROLES as readonly string[]).includes(role)) throw new HttpError(400, 'A role is ADMIN, MEMBER, PLANNER or VIEWER')
}

type Ctx = { user?: { id: string } | null }

/**
 * No project may be left without a project admin (spec §6.4). The rule is
 * enforced wherever a project would lose its last one — here for removal,
 * leaving and demotion, and in settings/leaving.ts for removal from the org.
 */
async function assertNotTheLastAdmin(projectId: string, userId: string, act: string, roleAfter: ProjectRole | null = null): Promise<void> {
  // Said early, before anything else is asked; what holds is `keepAnAdmin`, inside the change.
  const row = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { role: true },
  })
  // Not a member at all: say so, rather than letting Prisma's P2025 surface as a
  // 500 with its own message in front of the person.
  if (!row) throw new HttpError(404, 'That person is not a member of this project')
  if (row.role !== 'ADMIN' || roleAfter === 'ADMIN') return
  const admins = await prisma.projectMember.count({ where: { projectId, role: 'ADMIN' } })
  if (admins <= 1) throw new HttpError(400, noAdminLeft(act))
}

const noAdminLeft = (act: string) => `${act} would leave this project without an admin. Appoint another admin first.`

/** The same inside the change, with the project's people held: of two admins leaving at once, the second is refused. */
async function keepAnAdmin(tx: Prisma.TransactionClient, projectId: string, before: ProjectRole | null, act: string): Promise<void> {
  if (before !== 'ADMIN') return
  if ((await tx.projectMember.count({ where: { projectId, role: 'ADMIN' } })) === 0) throw new HttpError(400, noAdminLeft(act))
}

/** Their membership row as it stands, and the roles their teams here give them. */
async function standingOf(projectId: string, userId: string) {
  const row = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { role: true, direct: true, ownRole: true },
  })
  const teams = await prisma.projectTeam.findMany({
    where: { projectId, team: { people: { some: { userId } } } },
    select: { role: true, team: { select: { name: true } } },
  })
  return { row, teamRoles: teams.map(t => t.role), teamNames: teams.map(t => t.team.name) }
}

/** Refuses a change in their own right to someone who is a member only through teams. */
function refuseOnlyThroughTeams(row: { direct: boolean } | null, teamNames: string[], act: string): void {
  if (row && !row.direct) {
    throw new HttpError(400, `${act}: they are here through ${teamNames.join(', ') || 'a team'}, so they are changed in the team`)
  }
}

/**
 * Adding needs `mayManageProjectPeople`, for an org admin adding themselves too: their way into a private project
 * they are not in is to take it over, which is recorded and told to its members (`takeOver.ts`; spaces spec S9c),
 * never a quiet add.
 */
async function requireMayAdd(projectId: string, actorId: string, userId: string): Promise<void> {
  await refuseWhenClosed(projectId, 'Adding a person to this project')
  if (actorId === userId && (await isOrgAdmin(actorId)) && !(await mayManageProjectPeople(projectId, actorId))) {
    // A person's own project is refused next, in its own words, as before.
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { personalOwnerId: true } })
    if (project?.personalOwnerId) return
    throw new HttpError(403, 'An organisation admin joins a private project by taking it over, which its members are told of. Nothing was changed.')
  }
  await requireMayManageProjectPeople(projectId, actorId, 'Adding a person to this project')
}

export const addProjectMember = async (
  { projectId, userId, role = 'MEMBER' }: { projectId: string; userId: string; role?: ProjectRole },
  context: Ctx,
) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  requireId(projectId, 'project')
  requireId(userId, 'person')
  requireProjectRole(role)
  await requireMayAdd(projectId, context.user.id, userId)
  // A personal project has exactly one member (spec §4).
  await refuseOnPersonalProject(projectId, 'Adding a person')
  if (!(await isActivePerson(userId))) throw new HttpError(400, 'Only someone in the organisation can be added')
  // Adding somebody who is already a member in their own right is idempotent
  // and must not change their role: writing the default MEMBER would demote an
  // existing admin past the last-admin check that setProjectMemberRole applies
  // to that very write. Changing a role is its job. Someone here only through a
  // team becomes a member in their own right too, keeping the higher role.
  const actorId = context.user.id
  await prisma.$transaction(async (tx) => {
    await lockPeopleOf(tx, [projectId])
    const row = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } }, select: { direct: true } })
    if (!row?.direct) refuseRaisingOneself(await writePerson(tx, projectId, userId, role), actorId)
    if (!row) await recordEvent(tx, projectId, { kind: 'PEOPLE_ADDED', people: [userId] }, personActor(actorId))
  })
  partsMayHaveChanged([userId])
  return prisma.projectMember.findUniqueOrThrow({ where: { projectId_userId: { projectId, userId } } })
}

export const setProjectMemberRole = async (
  { projectId, userId, role }: { projectId: string; userId: string; role: ProjectRole },
  context: Ctx,
) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  requireId(userId, 'person')
  requireProjectRole(role)
  await requireMayManageProjectPeople(projectId, context.user.id, "Changing a member's role")
  await refuseOnPersonalProject(projectId, "Changing a member's role")
  const { row, teamRoles, teamNames } = await standingOf(projectId, userId)
  if (!row) throw new HttpError(404, 'That person is not a member of this project')
  refuseOnlyThroughTeams(row, teamNames, "Changing this person's role")
  // Their own role changes; a team's higher role still applies over it.
  const after = personRow(role, teamRoles)!.role
  // Promoting can never orphan a project; only demoting can.
  await assertNotTheLastAdmin(projectId, userId, 'Demoting this person', after)
  await changeOwnRole(projectId, userId, role, context.user.id, 'Demoting this person')
  return prisma.projectMember.findUniqueOrThrow({ where: { projectId_userId: { projectId, userId } } })
}

/**
 * Writes someone's role in their own right, or null to leave them here only through their teams. One who no longer
 * works here, a Viewer or a Planner now, loses what someone removed loses (`lossOfWork.ts`): nothing is done on their
 * behalf (adr-0102), so their open tasks here wait for someone else, and a run in progress finishes.
 */
async function changeOwnRole(projectId: string, userId: string, role: ProjectRole | null, actorId: string, act: string): Promise<void> {
  const ending: WorkEnding[] = [{ userId, siteIds: await sitesForMemberInProject(projectId, userId) }]
  const lost = await prisma.$transaction(async tx => {
    const change = await writePerson(tx, projectId, userId, role)
    refuseRaisingOneself(change, actorId)
    const { before, after } = change
    await keepAnAdmin(tx, projectId, before, act)
    const loses = losesTheWork(before, after)
    if (loses) await endWorkIn(tx, projectId, ending)
    return loses
  })
  if (lost) {
    void afterWorkEnded(projectId, ending)
    await handOverOpenTasks({ projectId, fromUserId: userId, destination: { kind: 'wait' }, actorId })
  } else {
    void leaveRoomsNoLongerAllowed([userId])
  }
}

/**
 * Ends someone's membership in their own right while a team keeps them here:
 * they stay with the team's role, so nothing of their work moves, unless that
 * role is Viewer or Planner.
 */
async function stayThroughTeams(projectId: string, userId: string, actorId: string, act: string) {
  await changeOwnRole(projectId, userId, null, actorId, act)
  return prisma.projectMember.findUniqueOrThrow({ where: { projectId_userId: { projectId, userId } } })
}

/** Ends one person's membership: the row, and all that ends with their work there (`lossOfWork.ts`). */
async function endMembership(projectId: string, userId: string, act: string, actorId: string) {
  const ending: WorkEnding[] = [{ userId, siteIds: await sitesForMemberInProject(projectId, userId) }]
  const removed = await prisma.$transaction(async tx => {
    await lockPeopleOf(tx, [projectId])
    const row = await tx.projectMember.delete({ where: { projectId_userId: { projectId, userId } } })
    await keepAnAdmin(tx, projectId, row.role, act)
    await endWorkIn(tx, projectId, ending)
    await recordEvent(tx, projectId, { kind: 'PEOPLE_REMOVED', people: [userId] }, personActor(actorId))
    return row
  })
  void afterWorkEnded(projectId, ending)
  return removed
}

/**
 * Removes a person from a project. Where the open tasks done on their behalf
 * here go is required, with no default (spec §3, People): another member, or
 * left waiting. The argument is optional in the type only so a screen built
 * before it still compiles; a call without it is refused.
 */
export const removeProjectMember = async (
  { projectId, userId, openTasks }: { projectId: string; userId: string; openTasks?: OpenTasksDestination },
  context: Ctx,
) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  await requireMayManageProjectPeople(projectId, context.user.id, 'Removing a person from this project')
  // Its owner can neither leave their personal project nor be removed from it.
  await refuseOnPersonalProject(projectId, 'Removing a person')
  let destination: OpenTasksDestination
  try {
    destination = parseOpenTasksDestination(openTasks)
  } catch (err) {
    throw new HttpError(400, (err as Error).message)
  }
  const { row, teamRoles, teamNames } = await standingOf(projectId, userId)
  refuseOnlyThroughTeams(row, teamNames, 'Removing this person')
  const staysAs = personRow(null, teamRoles)?.role ?? null
  await assertNotTheLastAdmin(projectId, userId, 'Removing this person', staysAs)
  if (staysAs !== null) return stayThroughTeams(projectId, userId, context.user.id, 'Removing this person')
  await checkOpenTasksDestination(projectId, userId, destination)
  const removed = await endMembership(projectId, userId, 'Removing this person', context.user.id)
  await handOverOpenTasks({ projectId, fromUserId: userId, destination, actorId: context.user.id })
  return removed
}

/**
 * Nobody joins a project by themselves (adr-0232): its work comes only from being added. Kept, refusing, for a page
 * loaded before the upgrade. A project they can't see answers as a missing one.
 */
export const joinProject = async ({ projectId }: { projectId: string }, context: Ctx): Promise<{ ok: true }> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  requireId(projectId, 'project')
  if (!(await isProjectVisibleTo(projectId, context.user.id))) throw new HttpError(404, 'Project not found')
  throw new HttpError(403, 'Nobody joins a project by themselves; ask one of its admins to add you. Nothing was changed.')
}

/**
 * Leaves a project. Refused for its last admin. Their open tasks here are left
 * waiting, as no choice was asked of them; a project admin hands them on.
 */
export const leaveProject = async ({ projectId }: { projectId: string }, context: Ctx): Promise<{ ok: true }> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  await refuseOnPersonalProject(projectId, 'Leaving')
  const { row, teamRoles, teamNames } = await standingOf(projectId, userId)
  refuseOnlyThroughTeams(row, teamNames, 'Leaving')
  const staysAs = personRow(null, teamRoles)?.role ?? null
  await assertNotTheLastAdmin(projectId, userId, 'Leaving', staysAs)
  if (staysAs !== null) {
    await stayThroughTeams(projectId, userId, userId, 'Leaving')
    return { ok: true }
  }
  await endMembership(projectId, userId, 'Leaving', userId)
  await handOverOpenTasks({ projectId, fromUserId: userId, destination: { kind: 'wait' }, actorId: userId })
  return { ok: true }
}

/**
 * Who may act is the member list whether the project is open or private
 * (adr-0099), so changing the access level changes only who else sees its
 * tasks (adr-0232): made narrower, those it no longer reaches lose them at
 * once. Open to the space (`SPACE`) reaches its space's members only
 * (`openTo.ts`); a personal project has no choice.
 */
export const setProjectAccessLevel = async (
  { projectId, accessLevel }: { projectId: string; accessLevel: ProjectAccessLevel },
  context: Ctx,
) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (typeof accessLevel !== 'string' || !ACCESS_LEVELS.includes(accessLevel)) throw new HttpError(400, 'An access level is OPEN, SPACE or PRIVATE')
  await requireProjectAdmin(projectId, context.user.id, "Changing this project's access level")
  await refuseOnPersonalProject(projectId, 'Changing the access level')
  const updated = await prisma.project.update({ where: { id: projectId }, data: { accessLevel } })
  // Whoever it no longer reaches is nobody on a list here, so every open screen is checked.
  void leaveRoomsNoLongerAllowed()
  await sendBackUnseen({ projectId })
  return updated
}
