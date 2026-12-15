import {
  type GetProjects,
  type GetProject,
  type GetProjectByKey,
  type GetBoards,
  type GetBoard,
  type GetTasks,
  type GetTask,
  type GetTaskByKey,
  type GetTaskComments,
  type GetAllBoards,
  type GetAllTasks,
  type GetActiveTaskCount,
} from 'wasp/server/operations'
import { HttpError } from 'wasp/server'
import { entitledProjectsFilter, projectsWithWork, visibleProjectsFilter } from './membership'
import { addedToProjectsFilter, requireSeesBoard, requireTaskReader, requireTasksReader } from './taskAccess'
import { withDisplayReasons } from './taskReasonDisplay'
import { rewordedOf, type TaskReworded } from './taskWords'
import { statedClientVersion } from '../server/clientScope'
import { withRunFacts } from './taskRunFacts'
import { withLatestResults } from '../server/controlplane/taskRunResults'
import { projectLeadOf } from './projectLead'
import { usernames } from './onBehalfOfOperations'
import type { Prisma } from '@prisma/client'
import type {
  BoardAcrossProjects, BoardFields, BoardView, GetBoardArgs, GetTaskByKeyArgs, GetTasksArgs, ProjectBoardsArgs,
  ProjectDetail, ProjectIdArgs, ProjectKeyArgs, ProjectListItem, ProjectTaskListItem, TaskByKey, TaskCommentListItem,
  TaskIdArgs, TaskListItem,
} from '@agenthix/core'
import { readAllBoards, readBoardFields, readBoardView } from './boardReads'
import { WARNED_SITE_SELECT, projectSiteAsShown } from '../sites/resources/projectSiteWarning'
import { projectDetail, projectFields, projectListItem, readsItsWork, type ReadsItsWork } from './projectWire'
import { isTaskState as isNewTaskState } from '@agenthix/core'
import {
  LISTED_TASK_INCLUDE, OPEN_COMMENTS, projectTaskListItem, TASK_KIND_INCLUDE, taskCommentView, taskFields, taskProjectFacts,
  type TaskProjectFacts,
} from './taskWire'

type OpenedRow = Parameters<typeof projectDetail>[0] & {
  executionSite: Parameters<typeof projectSiteAsShown>[0]
}

async function openedProject(project: OpenedRow, seesWork: boolean): Promise<ProjectDetail & ReadsItsWork> {
  return { ...readsItsWork(seesWork), ...projectDetail(project, {
    tasks: seesWork ? await withLatestResults(await withDisplayReasons(project.tasks)) : project.tasks,
    executionSite: seesWork ? projectSiteAsShown(project.executionSite) : null,
    lead: await projectLeadOf(project),
  }, seesWork) }
}

export const getProjects: GetProjects<void, Array<ProjectListItem>> = async (_args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const me = context.user.id
  // A private project the caller is not on is not listed at all: not seeing it
  // is what being private means (spec §6.4). One open to the caller is listed too,
  // marked as one they are not in. What each says of its work is for who may read that.
  const projects = await context.entities.Project.findMany({
    where: visibleProjectsFilter(me),
    orderBy: { updatedAt: 'desc' },
    include: {
      boards: { select: { id: true, view: true } },
      tasks: { select: { id: true, state: true, runState: true, executionState: true } },
      product: { select: { id: true, name: true, slug: true } },
      program: { select: { id: true, name: true, slug: true } },
      members: { where: { userId: me }, select: { role: true } },
    },
  })
  const withWork = await projectsWithWork(projects.map(p => p.id), me)
  return projects.map(p => projectListItem(
    p,
    p.personalOwnerId ? p.personalOwnerId === me : p.members.length > 0,
    p.members[0]?.role ?? null,
    withWork.has(p.id),
  ))
}

export const getProject: GetProject<ProjectIdArgs, ProjectDetail & ReadsItsWork> = async ({ projectId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const { seesWork } = await requireTasksReader(projectId, context.user.id)
  const project = await context.entities.Project.findUniqueOrThrow({
    where: { id: projectId },
    include: {
      boards: { orderBy: { createdAt: 'asc' } },
      tasks: {
        include: { assignedAgent: { select: { id: true, name: true, handle: true } }, ...TASK_KIND_INCLUDE },
        orderBy: { createdAt: 'desc' },
      },
      agents: {
        include: { agent: { select: { id: true, name: true, handle: true, avatarUrl: true } } },
        orderBy: { createdAt: 'asc' },
      },
      product: { select: { id: true, name: true, slug: true } },
      program: { select: { id: true, name: true, slug: true } },
      // Shown in the place's facts (every screen reviewed spec §3).
      executionSite: { select: WARNED_SITE_SELECT },
    },
  })
  return openedProject(project, seesWork)
}

export const getProjectByKey: GetProjectByKey<ProjectKeyArgs, ProjectDetail & ReadsItsWork> = async ({ key }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const project = await context.entities.Project.findUnique({
    where: { key },
    include: {
      boards: { orderBy: { createdAt: 'asc' } },
      tasks: {
        include: { assignedAgent: { select: { id: true, name: true, handle: true } }, ...TASK_KIND_INCLUDE },
        orderBy: { createdAt: 'desc' },
      },
      agents: {
        include: { agent: { select: { id: true, name: true, handle: true, avatarUrl: true } } },
        orderBy: { createdAt: 'asc' },
      },
      product: { select: { id: true, name: true, slug: true } },
      program: { select: { id: true, name: true, slug: true } },
      // Shown in the place's facts (every screen reviewed spec §3).
      executionSite: { select: WARNED_SITE_SELECT },
    },
  })
  // A key is guessable, so a project the caller cannot see must answer exactly
  // as one that does not exist — same status, same message, no key in it.
  // Checked after the lookup because the key, not the id, is what arrives here.
  if (!project) throw new HttpError(404, 'Project not found')
  const { seesWork } = await requireTasksReader(project.id, context.user.id)
  return openedProject(project, seesWork)
}

/** The project's Task state board, then its saved boards (boardReads.ts). A board is never archived. */
export const getBoards: GetBoards<ProjectBoardsArgs, BoardFields[]> = async ({ projectId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const { seesWork } = await requireTasksReader(projectId, context.user.id)
  return readBoardFields(projectId, seesWork)
}

/** One board, a saved one or the project's Task state board, with its tasks (boardReads.ts). */
export const getBoard: GetBoard<GetBoardArgs, BoardView> = async ({ boardId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const projectId = await requireSeesBoard(boardId, context.user.id)
  return readBoardView(boardId, projectId, (await requireTasksReader(projectId, context.user.id)).seesWork)
}

export const getTasks: GetTasks<GetTasksArgs, ProjectTaskListItem[]> = async (args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (args.state !== undefined && !isNewTaskState(args.state)) throw new HttpError(400, 'state must be BACKLOG, TODO, IN_PROGRESS or DONE')
  const { seesWork } = await requireTasksReader(args.projectId, context.user.id)
  const where: Prisma.TaskWhereInput = { projectId: args.projectId, ...(args.includeArchived ? {} : { archived: false }) }
  if (args.state) where.state = args.state
  const rows = await withRunFacts(await context.entities.Task.findMany({
    where,
    include: LISTED_TASK_INCLUDE,
    orderBy: { createdAt: 'desc' },
  }), () => seesWork)
  return rows.map(t => projectTaskListItem(t, seesWork))
}

export const getTask: GetTask<TaskIdArgs, (TaskListItem & { project: TaskProjectFacts }) | null> = async ({ taskId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  // A caller can transiently invoke this before its route param resolves; guard the
  // undefined id so Prisma doesn't 500 (the client re-queries with the real id).
  if (!taskId) return null
  const { seesWork } = await requireTaskReader(taskId, context.user.id)
  const task = await context.entities.Task.findUnique({
    where: { id: taskId },
    include: { ...LISTED_TASK_INCLUDE, project: { select: { id: true, name: true, key: true, personalSpace: true, personalOwnerId: true } } },
  })
  if (!task) return null
  const [shown] = await withRunFacts([task], () => seesWork)
  return { ...projectTaskListItem(shown, seesWork), project: taskProjectFacts(shown.project) }
}

const TASK_NOT_FOUND = 'Task not found'

export const getTaskByKey: GetTaskByKey<GetTaskByKeyArgs, TaskByKey & { project: ReadsItsWork; reworded?: TaskReworded | null }> = async ({ taskKey }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')

  const match = taskKey.match(/^([A-Z]{2,6})-(\d+)$/)
  if (!match) throw new HttpError(400, 'Invalid task key format. Expected e.g. DASH-42')

  const [, projectKey, numberStr] = match
  const number = parseInt(numberStr, 10)

  const project = await context.entities.Project.findUnique({
    where: { key: projectKey },
  })
  // Same rule as getProjectByKey: no project, and a project the caller cannot
  // see, are one answer — and so is a task number that does not exist.
  if (!project) throw new HttpError(404, TASK_NOT_FOUND)
  const { seesWork } = await requireTasksReader(project.id, context.user.id, TASK_NOT_FOUND)

  const task = await context.entities.Task.findFirst({
    where: { projectId: project.id, number },
    include: LISTED_TASK_INCLUDE,
  })
  if (!task) throw new HttpError(404, TASK_NOT_FOUND)

  const [shown] = await withRunFacts([task], () => seesWork)
  return { ...projectTaskListItem(shown, seesWork), taskKey, project: { ...projectFields(project, seesWork), ...readsItsWork(seesWork) }, ...(await rewordedForPages(task, seesWork)) }
}

/** Who changed what it says since a member read it, for hq's own page of it, and only for who sees the work. */
async function rewordedForPages(task: Parameters<typeof rewordedOf>[0], seesWork: boolean): Promise<{ reworded?: TaskReworded | null }> {
  return seesWork && statedClientVersion() === null ? { reworded: await rewordedOf(task) } : {}
}

export const getTaskComments: GetTaskComments<TaskIdArgs, TaskCommentListItem[]> = async ({ taskId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const { seesWork } = await requireTaskReader(taskId, context.user.id)
  const comments = await context.entities.TaskComment.findMany({
    where: { taskId, ...(seesWork ? {} : OPEN_COMMENTS) },
    orderBy: { createdAt: 'asc' },
    include: { agent: { select: { id: true, name: true, handle: true } } },
  })
  // A task is shared, so a person's comment names who wrote it: the reader's own say "You".
  const me = context.user.id
  const names = await usernames(comments.flatMap(c => (c.userId ? [c.userId] : [])))
  return comments.map(c => ({
    ...taskCommentView(c, seesWork),
    userName: c.userId === null ? null : c.userId === me ? 'You' : names.get(c.userId) ?? 'A removed person',
  }))
}

/** Every board in the projects the person was added to, each with its counts (boardReads.ts). */
export const getAllBoards: GetAllBoards<void, BoardAcrossProjects[]> = async (_args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return readAllBoards(context.user.id)
}

export const getAllTasks: GetAllTasks<{ includeArchived?: boolean }, any[]> = async ({ includeArchived }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const rows = await context.entities.Task.findMany({
    where: {
      ...(includeArchived ? {} : { archived: false }),
      project: addedToProjectsFilter(context.user.id),
    },
    include: {
      assignedAgent: { select: { id: true, name: true, handle: true } },
      project: { select: { id: true, name: true, key: true } },
      ...TASK_KIND_INCLUDE,
    },
    orderBy: { createdAt: 'desc' },
  })
  const withWork = await projectsWithWork(rows.map(t => t.projectId), context.user.id)
  const shown = new Map((await withDisplayReasons(rows.filter(t => withWork.has(t.projectId)))).map(t => [t.id, t]))
  return rows.map(t => shown.get(t.id) ?? { ...taskFields(t, false), assignedAgent: t.assignedAgent, project: t.project })
}

export const getActiveTaskCount: GetActiveTaskCount<void, number> = async (_args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.entities.Task.count({
    where: {
      runState: 'RUN_ACTIVE',
      archived: false,
      project: entitledProjectsFilter(context.user.id),
    },
  })
}
