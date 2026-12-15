/**
 * Who a person may ask for more in a project (tasks.md T5a): their role, as the line at the top of a task's details names
 * it, and the project's admins, who alone change a role. Admins are counted as every check counts them (access.md A5,
 * `projectAdmins`): the role that applies, their own or a team's, of people who have not left. Read by whoever sees its tasks; anyone
 * else is told it is not found, as for one that does not exist (A3). Its admins are no more than its people list,
 * `getProjectMembers`, already shows them; where it has none, the organisation's admins, whom everyone may know (T5b).
 */
import { HttpError, prisma } from 'wasp/server'
import { ACTIVE_PERSON, peopleByIds } from '../server/identity/people'
import { hideOtherVisitors } from '../demo/visitors'
import { projectAdmins } from './membership'
import { requireId } from './requireId'
import { taskStanding } from './taskAccess'

type Ctx = { user?: { id: string } | null }

export type RoleToAsk = {
  /** Their role, where it holds them back: null for who may do everything, or nothing, as in a closed project. */
  role: 'VIEWER' | 'PLANNER' | null
  /** Nothing in it changes, for anyone (spaces spec S18). */
  closed: boolean
  /** Whose admins they are: the project's, or, where it has none left, the organisation's (tasks.md T5b). */
  from: 'project' | 'organisation'
  /** Who gives a role, by name; empty where nobody is to be asked, or nobody is left to ask. */
  admins: { userId: string; name: string }[]
}

const NOTHING_TO_ASK: Omit<RoleToAsk, 'closed'> = { role: null, from: 'project', admins: [] }

/** By name, as the people list shows them; a demo's visitor sees no other visitor. */
async function named(ids: string[], viewerId: string): Promise<RoleToAsk['admins']> {
  const shown = await prisma.user.findMany({ where: { id: { in: ids }, ...ACTIVE_PERSON, ...hideOtherVisitors(viewerId) }, select: { id: true } })
  const people = await peopleByIds(shown.map(u => u.id))
  return shown.map(({ id }) => ({ userId: id, name: people.get(id)!.name }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId))
}

/** The organisation's admins: everyone may see who they are (tasks.md T5b). */
async function organisationAdmins(): Promise<string[]> {
  const rows = await prisma.userSettings.findMany({ where: { role: 'ADMIN' }, select: { userId: true } })
  return rows.map(r => r.userId)
}

export const getRoleToAsk = async ({ projectId }: { projectId: string }, context: Ctx): Promise<RoleToAsk> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  requireId(projectId, 'project')
  const userId = context.user.id
  const standing = await taskStanding(projectId, userId)
  if (standing === 'none') throw new HttpError(404, 'Project not found')
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { closedAt: true } })
  if (project.closedAt !== null) return { ...NOTHING_TO_ASK, closed: true }
  if (standing === 'manages') return { ...NOTHING_TO_ASK, closed: false }
  const role = standing === 'plans' ? 'PLANNER' : 'VIEWER'
  const admins = await named(await projectAdmins(projectId), userId)
  if (admins.length > 0) return { role, closed: false, from: 'project', admins }
  return { role, closed: false, from: 'organisation', admins: await named(await organisationAdmins(), userId) }
}
