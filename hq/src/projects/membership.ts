/**
 * Project entitlement (spec §6.4, ADR-0062, adr-0102, adr-0231). Two questions, asked apart: who does a project's
 * **work** (its files, conversations, runs and everything drawn from them), answered here, and who sees its **tasks**,
 * answered by `taskAccess.ts`. The work is its Members' and Admins'. A Viewer and a Planner have none of it: every
 * check here answers them as it answers someone outside the project, so a place nobody thought of refuses them, and
 * each place that shows tasks asks the other question by name. No organisation role grants or withholds work in a
 * project, and neither does a project being open (adr-0232), which shows its tasks and nothing else.
 *
 * A person who has left the organisation (adr-0100) has no member rows, and is
 * refused their own personal project too: they can neither act nor be chosen.
 *
 * An org admin is deliberately absent from `requireProjectMember` and
 * `requireProjectAdmin`. They manage a project's people in any project they
 * can see — an open one, or a private one they are in — visibly, in the member
 * list, and nothing more. A private project they are not in stays out of reach:
 * they see only that it exists (`orgAdminFacts.ts`), and their one way in is to
 * take it over, which is recorded and told to its members (`takeOver.ts`;
 * spaces spec S9b, S9c).
 *
 * A closed project (spaces spec S18; `closedProject.ts`) caps every standing at reading and refuses every admin
 * check, so nothing changes in it but Reopen, an org admin's move, the take-over and Remove's handover.
 */
import { roleWorks, WORKING_ROLES, type ProjectRole } from '@agenthix/core'
import { demoOn } from '../demo/demoMode'
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { requireId } from './requireId'
import { isOpenTo, openToFilter, OPEN_TO_SELECT } from './openTo'
import { CLOSED_REFUSAL, isProjectClosed } from './closedProject'

export type { ProjectRole }

/**
 * What the person may do with the project's work: do it, only read it, or nothing. `reads` is a Member or an Admin in
 * a closed project, and a visitor to the live demo; a Viewer and a Planner have `none`.
 */
export type ProjectStanding = 'works' | 'reads' | 'none'

export async function projectStanding(projectId: string, userId: string): Promise<ProjectStanding> {
  return (await standingOf(projectId, userId)).standing
}

/**
 * The standing, and whether the project is closed. A closed project (spaces spec S18) caps every standing at
 * reading, its owner's and its admins' included, so every check built on this one honours it.
 */
async function standingOf(projectId: string, userId: string): Promise<{ standing: ProjectStanding; closed: boolean }> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { personalOwnerId: true, closedAt: true, personalOwner: { select: { deactivatedAt: true } } },
  })
  if (!project) return { standing: 'none', closed: false }
  const closed = project.closedAt !== null
  const capped = (s: ProjectStanding): ProjectStanding => (closed && s === 'works' ? 'reads' : s)
  // A personal project is its owner's alone, whatever its member rows say
  // (agents own schedule spec §4) — checked first, so no other row can open it.
  if (project.personalOwnerId) {
    const owner = project.personalOwnerId === userId && project.personalOwner?.deactivatedAt === null
    return { standing: owner ? capped('works') : 'none', closed }
  }
  const role = await projectRole(projectId, userId)
  if (roleWorks(role)) return { standing: capped('works'), closed }
  // The live demo's visitors are its sample projects' Viewers, there to see the work (adr-0186).
  return { standing: role === 'VIEWER' && demoOn() ? 'reads' : 'none', closed }
}

/** The roles whose holders may read a project's work. */
const readingRoles = (): ProjectRole[] => (demoOn() ? [...WORKING_ROLES, 'VIEWER'] : [...WORKING_ROLES])

/** Whether the person may read the project's work: a Member or Admin, or its owner if it is their own. */
export async function isProjectMember(projectId: string, userId: string): Promise<boolean> {
  return (await projectStanding(projectId, userId)) !== 'none'
}

/** Whether the person may work in the project (adr-0102): a Member or Admin of it, or its owner if it is their own. */
export async function mayWorkInProject(projectId: string, userId: string): Promise<boolean> {
  return (await projectStanding(projectId, userId)) === 'works'
}

export const VIEWER_REFUSAL = 'A Viewer sees its tasks and a Planner plans them; ask one of its admins.'

export const NOTHING_CHANGED = 'Nothing was changed.'

/**
 * The browser's refusal for anything that changes a project: a non-member, then a Viewer, each told why and who
 * holds the right. Every caller checks before it changes anything, so nothing was.
 */
export async function requireMayWorkInProject(projectId: string, userId: string, what: string): Promise<void> {
  const { standing, closed } = await standingOf(projectId, userId)
  if (standing === 'none' && (await projectRole(projectId, userId)) === null) {
    throw new HttpError(403, `${what} requires membership of this project; ask one of its admins to add you. ${NOTHING_CHANGED}`)
  }
  if (standing !== 'works' && closed) throw new HttpError(403, `${what} is refused. ${CLOSED_REFUSAL} ${NOTHING_CHANGED}`)
  if (standing !== 'works') throw new HttpError(403, `${what} needs the Member or Admin role in this project. ${VIEWER_REFUSAL} ${NOTHING_CHANGED}`)
}

/** The shared projects whose work this person may read, closed ones included: never a personal project, their own included. */
export function sharedWorkProjectsFilter(userId: string) {
  return { personalOwnerId: null, members: { some: { userId, role: { in: readingRoles() } } } } satisfies Prisma.ProjectWhereInput
}

/** The shared projects this person does the work of, as it stands: a Member's or Admin's that is not closed. */
export function worksInProjectsFilter(userId: string) {
  return { personalOwnerId: null, closedAt: null, members: { some: { userId, role: { in: [...WORKING_ROLES] } } } } satisfies Prisma.ProjectWhereInput
}

/**
 * A Prisma `where` that keeps only the projects whose work this person may read: the ones they are a Member or Admin
 * of, and their own personal project and nobody else's. The same rule as `isProjectMember`, in one query. A personal
 * project is excluded from the first branch rather than trusted to have one member.
 */
export function entitledProjectsFilter(userId: string) {
  return { OR: [sharedWorkProjectsFilter(userId), { personalOwnerId: userId }] }
}

/**
 * The projects a person may see listed, by name: the ones they have any role in, and every project open to them
 * (`openTo.ts`). It says a project exists and no more. Its work is `entitledProjectsFilter`'s, its tasks are
 * `taskAccess.ts`'s.
 */
export function visibleProjectsFilter(userId: string): Prisma.ProjectWhereInput {
  return { OR: [{ personalOwnerId: null, members: { some: { userId } } }, { personalOwnerId: userId }, openToFilter(userId)] }
}

/** Whether the person may see that the project exists: whoever has a role in it, or it is open to. */
export async function isProjectVisibleTo(projectId: string, userId: string): Promise<boolean> {
  return (await prisma.project.count({ where: { AND: [{ id: projectId }, visibleProjectsFilter(userId)] } })) > 0
}

/** The people who may read a project's work: its Members and Admins, or a personal project's owner alone. */
export async function projectReaders(projectId: string, db: Pick<Prisma.TransactionClient, 'project' | 'projectMember'> = prisma): Promise<string[]> {
  const project = await db.project.findUnique({ where: { id: projectId }, select: { personalOwnerId: true } })
  if (!project) return []
  if (project.personalOwnerId) return [project.personalOwnerId]
  const rows = await db.projectMember.findMany({ where: { projectId, role: { in: readingRoles() } }, select: { userId: true } })
  return rows.map(r => r.userId)
}

/** Of these projects, the ones whose work the person may read: for a read of many projects, what each may say of it. */
export async function projectsWithWork(projectIds: string[], userId: string): Promise<Set<string>> {
  const rows = await prisma.project.findMany({ where: { AND: [{ id: { in: projectIds } }, entitledProjectsFilter(userId)] }, select: { id: true } })
  return new Set(rows.map(r => r.id))
}

/** The shared projects this person is an admin of. */
export function administeredProjectsFilter(userId: string) {
  return { personalOwnerId: null, members: { some: { userId, role: 'ADMIN' } } } satisfies Prisma.ProjectWhereInput
}

/** A shared project's admins who have not left, for whoever must be asked or told. */
export async function projectAdmins(projectId: string): Promise<string[]> {
  const rows = await prisma.projectMember.findMany({ where: { projectId, role: 'ADMIN', user: { deactivatedAt: null } }, select: { userId: true } })
  return rows.map(r => r.userId)
}

export async function requireProjectMember(projectId: string, userId: string, what: string): Promise<void> {
  if (await isProjectMember(projectId, userId)) return
  const needed = (await projectRole(projectId, userId)) === null ? 'requires membership of this project' : 'needs the Member or Admin role in this project'
  throw new HttpError(403, `${what} ${needed}`)
}

export async function projectRole(projectId: string, userId: string): Promise<ProjectRole | null> {
  requireId(projectId, 'project')
  const row = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { role: true },
  })
  return row?.role ?? null
}

/** The role each of these people has in the project, those who have one. */
export async function projectRolesOf(projectId: string, userIds: string[]): Promise<Map<string, ProjectRole>> {
  const rows = await prisma.projectMember.findMany({ where: { projectId, userId: { in: userIds } }, select: { userId: true, role: true } })
  return new Map(rows.map(r => [r.userId, r.role]))
}

/**
 * Whether the person administers the project as its role says, closed or not: an admin of it, or a personal
 * project's own active owner. Only Close and Reopen ask this; every other admin check is capped while it is closed.
 */
export async function administersProject(projectId: string, userId: string): Promise<boolean> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { personalOwnerId: true, personalOwner: { select: { deactivatedAt: true } } },
  })
  if (!project) return false
  if (project.personalOwnerId) return project.personalOwnerId === userId && project.personalOwner?.deactivatedAt === null
  return (await projectRole(projectId, userId)) === 'ADMIN'
}

export async function requireProjectAdmin(projectId: string, userId: string, what: string): Promise<void> {
  if ((await projectRole(projectId, userId)) !== 'ADMIN') {
    throw new HttpError(403, `${what} requires being an admin of this project`)
  }
  if (await isProjectClosed(projectId)) throw new HttpError(403, `${what} is refused. ${CLOSED_REFUSAL} ${NOTHING_CHANGED}`)
}

export async function isOrgAdmin(userId: string): Promise<boolean> {
  const settings = await prisma.userSettings.findUnique({ where: { userId }, select: { role: true } })
  return settings?.role === 'ADMIN'
}

/**
 * Whether the person may change this project's people — add, promote, demote,
 * remove: its admins, and the organisation's admins in a project they can see
 * (adr-0062, annotated 2026-10-08): one open to them, or one they are in. A
 * project open only to a space they are not in is not reached, nor a private one; a person's own project is nobody's to change.
 */
export async function mayManageProjectPeople(projectId: string, userId: string): Promise<boolean> {
  requireId(projectId, 'project')
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { ...OPEN_TO_SELECT, closedAt: true } })
  // Closed, nobody's people change but by the take-over and Remove's handover, which write the rows themselves.
  if (!project || project.closedAt !== null) return false
  if ((await projectRole(projectId, userId)) === 'ADMIN') return true
  if (project.personalOwnerId) return false
  if (!(await isOrgAdmin(userId))) return false
  return (await isOpenTo(project, userId)) || (await projectRole(projectId, userId)) !== null
}

export async function requireMayManageProjectPeople(projectId: string, userId: string, what: string): Promise<void> {
  if (!(await mayManageProjectPeople(projectId, userId))) {
    if (await isProjectClosed(projectId)) throw new HttpError(403, `${what} is refused. ${CLOSED_REFUSAL} ${NOTHING_CHANGED}`)
    throw new HttpError(403, `${what} requires being an admin of this project or of the organisation`)
  }
}

/**
 * Who may assign an agent to a project: its admins, and the organisation's
 * admins for any project but a person's own (every screen reviewed spec §3,
 * Organisation › Agents). Assigning reads nothing in the project; it is visible
 * in the project's Agents tool.
 */
export async function requireMayAssignAgents(projectId: string, userId: string): Promise<void> {
  requireId(projectId, 'project')
  if (await isProjectClosed(projectId)) {
    throw new HttpError(403, `Assigning an agent to this project is refused. ${CLOSED_REFUSAL} ${NOTHING_CHANGED}`)
  }
  if ((await projectRole(projectId, userId)) === 'ADMIN') return
  const [orgAdmin, project] = await Promise.all([
    isOrgAdmin(userId),
    prisma.project.findUnique({ where: { id: projectId }, select: { personalOwnerId: true } }),
  ])
  if (orgAdmin && project && !project.personalOwnerId) return
  throw new HttpError(403, 'Assigning an agent to this project requires being an admin of this project or of the organisation')
}

/**
 * The projects this person is the only admin of. Removing them from one of
 * these projects is refused; removing them from the organisation hands each
 * to a next admin in the same act (spaces spec S9d, `settings/removalHandover.ts`).
 * Takes the transaction's client, so the act can ask again inside it.
 */
export async function projectsLeftWithoutAnAdmin(
  userId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<{ id: string; name: string; key: string }[]> {
  // A personal project is never orphaned: nobody else is ever its member.
  const administered = await db.projectMember.findMany({
    where: { userId, role: 'ADMIN', project: { personalOwnerId: null } },
    select: { project: { select: { id: true, name: true, key: true } } },
  })
  const orphaned: { id: string; name: string; key: string }[] = []
  for (const { project } of administered) {
    const admins = await db.projectMember.count({
      where: { projectId: project.id, role: 'ADMIN' },
    })
    if (admins <= 1) orphaned.push(project)
  }
  return orphaned
}
