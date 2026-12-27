/**
 * Who sees a project's **tasks** and who changes them (adr-0231, adr-0232): its tasks, boards, sprints, milestones and
 * timeline, their comments, and nothing of the work behind them, which is `membership.ts`'s question. Each place that
 * shows or changes tasks asks here by name; everywhere else goes on asking for the work, and refuses a Viewer and a
 * Planner.
 *
 * | | |
 * |---|---|
 * | `manages` | a Member or an Admin, or the owner of their own project |
 * | `plans` | a Planner: adds tasks and changes them |
 * | `views` | a Viewer, and anyone the project is open to; everyone, in a closed project |
 * | `none` | anyone else, to whom its tasks do not exist |
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { roleWorks, WORKING_ROLES, type ProjectRole } from '@agenthix/core'
import { DEMO_REFUSAL, demoOn } from '../demo/demoMode'
import { CLOSED_REFUSAL, isProjectClosed } from './closedProject'
import { isProjectMember, NOTHING_CHANGED, projectRole, visibleProjectsFilter } from './membership'
import { isOpenTo, OPEN_TO_SELECT } from './openTo'
import { requireId } from './requireId'
import { projectOfBoardOrNull, projectOfTaskOrNull } from './resourceEntitlement'

export type TaskStanding = 'manages' | 'plans' | 'views' | 'none'

/** The roles whose holders add and change tasks. */
export const PLANNING_ROLES = [...WORKING_ROLES, 'PLANNER'] as const satisfies readonly ProjectRole[]

function standingOfRole(role: ProjectRole | null): TaskStanding {
  if (roleWorks(role)) return 'manages'
  if (role === 'PLANNER') return 'plans'
  return role === 'VIEWER' ? 'views' : 'none'
}

export async function taskStanding(projectId: string, userId: string): Promise<TaskStanding> {
  const project = await prisma.project.findUnique({
    where: { id: projectId }, select: { ...OPEN_TO_SELECT, closedAt: true, personalOwner: { select: { deactivatedAt: true } } },
  })
  if (!project) return 'none'
  const capped = (s: TaskStanding): TaskStanding => (project.closedAt !== null && s !== 'none' ? 'views' : s)
  // A personal project is its owner's alone, whatever its member rows say; checked first, so nothing else opens it.
  if (project.personalOwnerId !== null) {
    return project.personalOwnerId === userId && project.personalOwner?.deactivatedAt === null ? capped('manages') : 'none'
  }
  const own = standingOfRole(await projectRole(projectId, userId))
  if (own !== 'none') return capped(own)
  return (await isOpenTo(project, userId)) ? 'views' : 'none'
}

export async function seesTasks(projectId: string, userId: string): Promise<boolean> {
  return (await taskStanding(projectId, userId)) !== 'none'
}

/** Whether the person may add and change the project's tasks: a Planner, a Member or an Admin, while it is not closed. */
export async function mayPlanInProject(projectId: string, userId: string): Promise<boolean> {
  const standing = await taskStanding(projectId, userId)
  return standing === 'plans' || standing === 'manages'
}

/**
 * The projects whose tasks the person sees, as a `where`: `seesTasks` in one query. A project whose tasks they don't
 * see is one they don't know of, so it is the same list as the projects they may see named.
 */
export const taskProjectsFilter = (userId: string): Prisma.ProjectWhereInput => visibleProjectsFilter(userId)

/**
 * The projects whose tasks the person sees because they were added to them, in any role, or it is their own: what a
 * list across projects holds. One that is only open to them is opened by going to it, never listed among theirs.
 */
export function addedToProjectsFilter(userId: string): Prisma.ProjectWhereInput {
  return { OR: [{ personalOwnerId: null, members: { some: { userId } } }, { personalOwnerId: userId }] }
}

/** The projects the person may add tasks to and change them in, as a `where`: `mayPlanInProject` in one query. */
export function planProjectsFilter(userId: string): Prisma.ProjectWhereInput {
  return {
    closedAt: null,
    OR: [{ personalOwnerId: null, members: { some: { userId, role: { in: [...PLANNING_ROLES] } } } }, { personalOwnerId: userId }],
  }
}

/**
 * The READ side: a project, task or board whose tasks the person can't see answers exactly as one that does not exist,
 * in status and in words, so neither says there is anything there.
 */
export async function requireSeesTasks(projectId: string, userId: string, notFound = 'Project not found'): Promise<void> {
  requireId(projectId, 'project')
  if (!(await seesTasks(projectId, userId))) throw new HttpError(404, notFound)
}

/** Who a project's tasks are read for, and whether they read its work too: what builds an answer about a task is handed it. */
/**
 * `mayChooseOwner`: the reader says who the project's tasks are for (`choosesWhoTasksAreFor`), so a task held because its
 * person lost access needs them (core's `needsPersonReason`); unsaid, it does not.
 */
export type TasksReader = { userId: string; seesWork: boolean; mayChooseOwner?: boolean }

/** As `setTaskOnBehalfOf` decides: whoever works in the project, while it isn't closed. */
export async function choosesWhoTasksAreFor(projectId: string, userId: string): Promise<boolean> {
  return roleWorks(await projectRole(projectId, userId)) && !(await isProjectClosed(projectId))
}

/**
 * `requireSeesTasks`, and whether the reader reads the project's work too: the two shapes every answer about its tasks
 * has (access.md A7). Every read of tasks asks here, and hands its answer to what builds the read's.
 */
export async function requireTasksReader(projectId: string, userId: string, notFound = 'Project not found'): Promise<{ projectId: string } & TasksReader> {
  await requireSeesTasks(projectId, userId, notFound)
  const [seesWork, mayChooseOwner] = await Promise.all([isProjectMember(projectId, userId), choosesWhoTasksAreFor(projectId, userId)])
  return { projectId, userId, seesWork, mayChooseOwner }
}

/** `requireTasksReader` for the project of a task. */
export async function requireTaskReader(taskId: string, userId: string): Promise<{ projectId: string } & TasksReader> {
  const projectId = await requireSeesTask(taskId, userId)
  const [seesWork, mayChooseOwner] = await Promise.all([isProjectMember(projectId, userId), choosesWhoTasksAreFor(projectId, userId)])
  return { projectId, userId, seesWork, mayChooseOwner }
}

export async function canSeeTask(taskId: string, userId: string): Promise<boolean> {
  const projectId = await projectOfTaskOrNull(taskId)
  return projectId !== null && (await seesTasks(projectId, userId))
}

export async function requireSeesTask(taskId: string, userId: string, notFound = 'Task not found'): Promise<string> {
  requireId(taskId, 'task')
  const projectId = await projectOfTaskOrNull(taskId)
  if (projectId === null || !(await seesTasks(projectId, userId))) throw new HttpError(404, notFound)
  return projectId
}

export async function requireSeesBoard(boardId: string, userId: string, notFound = 'Board not found'): Promise<string> {
  requireId(boardId, 'board')
  const projectId = await projectOfBoardOrNull(boardId)
  if (projectId === null || !(await seesTasks(projectId, userId))) throw new HttpError(404, notFound)
  return projectId
}

/** Someone let in to a project's tasks, and whether they see its work besides. */
export type Planner = { projectId: string } & TasksReader

export const PLANNING_REFUSAL = 'A Viewer sees its tasks and comments on them; ask one of its admins to make you a Planner.'

/**
 * The WRITE side: who may add and change the project's tasks. Someone who can't see them is told there is no such
 * project; someone who only sees them, which role it takes. Every caller checks before it changes anything, and then
 * whether what is asked is of the work (`workFields.ts`), which a Planner doesn't change.
 */
export async function requireMayPlan(projectId: string, userId: string, what: string, notFound = 'Project not found'): Promise<Planner> {
  const standing = await taskStanding(projectId, userId)
  if (standing === 'manages' || standing === 'plans') return { projectId, userId, seesWork: standing === 'manages' }
  if (standing === 'none') throw new HttpError(404, notFound)
  if (await isProjectClosed(projectId)) throw new HttpError(403, `${what} is refused. ${CLOSED_REFUSAL} ${NOTHING_CHANGED}`)
  throw new HttpError(403, `${what} needs the Planner, Member or Admin role in this project. ${PLANNING_REFUSAL} ${NOTHING_CHANGED}`)
}

export async function requireMayPlanTask(taskId: string, userId: string, what: string): Promise<Planner> {
  requireId(taskId, 'task')
  const projectId = await projectOfTaskOrNull(taskId)
  if (projectId === null) throw new HttpError(404, 'Task not found')
  return requireMayPlan(projectId, userId, what, 'Task not found')
}

/**
 * Who may comment on a task: anyone who sees it, while its project is not closed (tasks.md T17). The live demo's
 * visitors read its sample's tasks and write nothing there (access.md A6b).
 */
export async function requireMayComment(taskId: string, userId: string): Promise<Planner> {
  const what = 'Commenting on this task'
  const reader = await requireTaskReader(taskId, userId)
  if (await isProjectClosed(reader.projectId)) throw new HttpError(403, `${what} is refused. ${CLOSED_REFUSAL} ${NOTHING_CHANGED}`)
  if (demoOn() && !(await mayPlanInProject(reader.projectId, userId))) throw new HttpError(403, DEMO_REFUSAL)
  return reader
}
