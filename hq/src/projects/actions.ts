/**
 * Project Actions — CRUD Operations
 * ===================================
 *
 * Thin Wasp action wrappers: authenticate, then delegate to projectService.
 * Business logic lives in projectService.ts.
 */
import {
  type CreateProject,
  type UpdateProject,
  type DeleteProject,
  type CreateTask,
  type UpdateTask,
  type DeleteTask,
  type MoveTaskToColumn,
  type AddAgentToProject,
  type RemoveAgentFromProject,
  type AddTaskComment,
  type RunTask,
} from 'wasp/server/operations'
import { HttpError, prisma } from 'wasp/server'
import { MEMBERSHIP_METHODS } from '@agenthix/core'
import type { AddTaskCommentArgs, CreateTaskArgs, MoveTaskToColumnArgs, ProjectAccessLevel, TaskCommentView, TaskFields } from '@agenthix/core'
import { taskCommentView, taskFieldsFor, taskNow } from './taskWire'
import { checkedMilestone, checkedOperational } from './planning/milestones'
import { checkedParent } from './planning/parent'
import { checkedTaskModel } from '../models-settings/taskModelChoice'
import { createTaskArgs, requireCommentContent, updateTaskArgs } from './taskArgs'
import { taskRunner } from '../agents/TaskRunner'
import { replaceTaskRequests } from '../agents/manifestRequests'
import { requireRole } from '../server/identity/requireRole'
import { requireDefaultSiteRef } from '../sites/localSite'
import { requireMayCreateProjectIn } from '../spaces/projectCreateGate'
import { isOrgAdmin, NOTHING_CHANGED, requireProjectAdmin, requireMayAssignAgents } from './membership'
import { checkedNewOwner, usernames } from './onBehalfOfOperations'
import { requireMentions } from './taskMentions'
import { requireMayComment, requireMayPlan, requireMayPlanTask, seesTasks } from './taskAccess'
import { refuseChangingRuns, refuseWorkFields } from './workFields'
import { deletePlannedTask } from './deletePlannedTask'
import { requireOpenTopic } from './taskStateService'
import { requireTaskAccess, requireAgentOnProject } from './resourceEntitlement'
import { originByPerson, personQueuer } from './taskOnBehalfOf'
import { checkedTaskWorkspace } from '../branches/taskWorkspace'
import { askedToStart, RUNNABLE_AGAIN } from './taskQueueing'
import { rethrowLocationFileErrorAsHttp } from '../storage/httpErrors'
import { findProjectStorageSite, removeProjectStorageOnSite } from './projectStorageRemoval'
import { projectFilesThatStay } from '../sites/filesThatStay'
import { stopProjectRuns } from './projectRunStop'
import { refuseOnPersonalProject, refuseRenamingYourSpace, requireMayDeleteProject } from './personalProject'
import { heldInstructionRows, deliverHeldInstructionsTo } from '../sites/heldInstructions'
import { computersOfProjects } from '../computers/leaving'
import { deleteTaskSessionsOnSites } from '../sessions/taskSessionDeletion'
import { sitesForProject } from '../sites/membershipEnding'
import { closeProjectConversations, closeProjectSessions, declineWaitingInProject } from '../conversations/closing'
import { notifyBoardsOfTasks } from './boardNotify'
import { LOST_ACCESS_REASON } from './taskOnBehalfOf'
import { LOST_ACCESS_RUN_REFUSAL, isAnswerWait, WAITING_FOR_ANSWER_RUN_REFUSAL } from '../agents/taskExecutionReasons'
import { personActor } from './taskActivity'
import { ownerHasRead } from './owner/changeOwner'
import { READ_BY_A_MEMBER } from './taskWords'
import { recordTakenUp, takenUpBy } from './takeUp'
import { moveTask as moveTaskInPlan } from './taskColumnService'
import { refuseWhileRunning } from './taskArchiveActions'
import { checkedNewProjectDates, checkedProjectDates } from './projectDates'
import {
  createProject as createProjectRecord,
  updateProject as updateProjectRecord,
  deleteProject as deleteProjectRecord,
  createTask as createTaskRecord,
  updateTask as updateTaskRecord,
  deleteTask as deleteTaskRecord,
  addAgentToProject as addAgentToProjectRecord,
  removeAgentFromProject as removeAgentFromProjectRecord,
  createTaskComment,
} from './projectService'

const PERSONAL_IS_ELSEWHERE = 'New project makes a shared project in a team space; a personal project is made in your own space. Nothing was changed.'

export const createProject: CreateProject<
  {
    name: string; description?: string; productId?: string; programId?: string; key?: string; siteId?: string; billingProfileId?: string; spaceId: string
    accessLevel?: ProjectAccessLevel; startsOn?: string | null; finishesOn?: string | null
  },
  any
> = async (args, context) => {
  // Only a team space's admins create its projects (spaces spec S7), an org admin too only once appointed one (S9);
  // the creator becomes its first admin. Who pays for it, and which product or program it is filed under, stay an
  // organisation admin's, as they are once it exists.
  await requireRole(context, 'MEMBER', 'Creating a project')
  if ((args as { personalOwnerId?: unknown }).personalOwnerId !== undefined) throw new HttpError(400, PERSONAL_IS_ELSEWHERE)
  if (typeof args.spaceId !== 'string' || !args.spaceId.trim()) {
    throw new HttpError(400, 'Choose a space for the project. Nothing was changed.')
  }
  const space = await requireMayCreateProjectIn(args.spaceId.trim(), context.user!.id)
  if (args.accessLevel !== undefined && !(['OPEN', 'SPACE', 'PRIVATE'] as unknown[]).includes(args.accessLevel)) {
    throw new HttpError(400, "Who can see a project's tasks is OPEN, SPACE or PRIVATE. Nothing was changed.")
  }
  const dates = checkedNewProjectDates(args)
  if ((args.billingProfileId || args.productId || args.programId) && !(await isOrgAdmin(context.user!.id))) {
    throw new HttpError(
      403,
      'Choosing the billing profile, product or program of a new project is for an organisation admin. ' +
        'Leave them out: the project bills to the default profile, and an organisation admin can change it in Settings. Nothing was changed.',
    )
  }
  // With no site registered there is nothing to pick, and the person needs to
  // hear that rather than "pick one" or "that one is not available".
  const defaultSite = await requireDefaultSiteRef()

  // A project's workspace is real bytes on one machine's disk, so the machine is
  // part of what a project is. With none picked, it goes on the space's default
  // site while that one is available, else on hq's own default site.
  const spaceSite = !args.siteId && space.defaultSiteId
    ? await prisma.executionSite.findUnique({ where: { id: space.defaultSiteId } })
    : null
  const site = spaceSite && spaceSite.status !== 'REVOKED'
    ? spaceSite
    : await prisma.executionSite.findUnique({ where: { siteId: args.siteId ?? defaultSite.siteId } })
  if (!site || site.status === 'REVOKED') {
    throw new HttpError(400, 'That Execution Site is not available')
  }

  // Only the fields the dialog sends are taken: nothing else posted reaches the project.
  const { name, description, productId, programId, key, billingProfileId, accessLevel } = args
  try {
    return await createProjectRecord({
      name, description, productId, programId, key, billingProfileId, accessLevel,
      dates, executionSiteId: site.id, createdByUserId: context.user!.id, space: { id: space.id },
    })
  } catch (err) {
    // The project's starter documents are seeded by the site that holds them,
    // so a site that is down or refuses the seed is reported as what it is
    // rather than as a fault in hq.
    rethrowLocationFileErrorAsHttp(err)
  }
}

export const updateProject: UpdateProject<
  {
    projectId: string
    name?: string
    description?: string
    key?: string
    productId?: string | null
    programId?: string | null
    defaultAgentId?: string | null
    startsOn?: string | null
    finishesOn?: string | null
  },
  any
> = async (args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')

  // Two different acts can arrive on this one operation, and each is gated by
  // the person it belongs to (spec §6.4). Which product or program a project
  // belongs to is the org's structure (ADR-0061) and the org admin's; the
  // project's own fields are its admin's. An org admin who is not a member of a
  // private project must still be able to file it, so filing alone must not
  // demand project admin — and a project admin must not be able to re-file it.
  const filing = args.productId !== undefined || args.programId !== undefined
  const ownFields =
    args.name !== undefined ||
    args.description !== undefined ||
    args.key !== undefined ||
    args.defaultAgentId !== undefined ||
    args.startsOn !== undefined ||
    args.finishesOn !== undefined

  if (filing) {
    await requireRole(context, 'ADMIN', 'Filing a project under a product or program')
    // Filing would list it under a product or program others can open.
    await refuseOnPersonalProject(args.projectId, 'Filing under a product or program')
  }
  if (ownFields || !filing) {
    await requireProjectAdmin(args.projectId, context.user.id, 'Changing this project')
    await refuseRenamingYourSpace(args.projectId, args)
  }
  if (args.defaultAgentId) {
    const assigned = await prisma.projectAgent.findUnique({
      where: { projectId_agentId: { projectId: args.projectId, agentId: args.defaultAgentId } },
    })
    if (!assigned) throw new HttpError(400, "The default agent must be one of this project's agents")
  }
  // Its dates are its admins' (spaces spec S17), checked before anything is written.
  const dates = await checkedProjectDates(args.projectId, args)
  const { startsOn: _s, finishesOn: _f, ...fields } = args
  return updateProjectRecord({ ...fields, dates })
}

export const deleteProject: DeleteProject<{ projectId: string }, any> = async ({ projectId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  // The org admin for an organisation project; the owner for a personal project, never the space.
  await requireMayDeleteProject(context, projectId)
  // The site is read off the project's row, so it is asked for first; the
  // folder goes only once the delete has committed, and never fails it.
  const siteId = await findProjectStorageSite(projectId)
  const stays = await projectFilesThatStay(projectId, context)
  // Its running and queued work stops first: a run outliving its project keeps
  // its storage and its credentials. Refuses the delete if that is unconfirmed.
  await stopProjectRuns(projectId, siteId)
  // Its tasks' conversations are deleted on their sites; hq's copies go with the project below.
  await deleteTaskSessionsOnSites({ projectId }, siteId)
  // Its homes and containers go too, told to each site that holds any; the
  // instruction is held with the delete, so a site that is down gets it later.
  // Its conversations in hq close with it.
  const instructSites = await sitesForProject(projectId, siteId)
  const endItsComputers = await computersOfProjects([projectId])
  await deleteProjectRecord(projectId, async tx => {
    await tx.heldSiteInstruction.createMany({
      data: heldInstructionRows(instructSites, { method: MEMBERSHIP_METHODS.projectDeleted, params: { projectId } }),
    })
    await closeProjectConversations(tx, projectId, 'PROJECT_DELETED')
    await closeProjectSessions(tx, projectId)
  })
  void deliverHeldInstructionsTo(instructSites)
  void endItsComputers()
  void declineWaitingInProject(projectId)
  await removeProjectStorageOnSite(projectId, siteId)
  return { stays }
}

export const createTask: CreateTask<CreateTaskArgs, TaskFields> = async (given, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const args = createTaskArgs(given)
  const me = context.user.id
  const { seesWork } = await requireMayPlan(args.projectId, context.user.id, 'Creating a task in this project')
  refuseWorkFields(given, seesWork, { making: true })
  if (args.assignedAgentId) await requireAgentOnProject(args.projectId, args.assignedAgentId)
  // The model a task names is not part of the mobile app's contract: it is read off the request here.
  const modelChoice = !seesWork ? null : await checkedTaskModel((given as { modelChoice?: unknown }).modelChoice, { projectId: args.projectId, agentId: args.assignedAgentId, userId: context.user.id })
  // So is its workspace (live preview spec, part 2): read off the request, and checked to be one of the project's.
  const workspaceId = await checkedTaskWorkspace(args.projectId, (given as { workspaceId?: unknown }).workspaceId)
  // Before the task is made, so a parent they can't open leaves no task behind.
  const { parentId: named, ...fields } = args
  const parentId = await checkedParent(named, projectId => seesTasks(projectId, me), { projectId: args.projectId })
  // Nor one put on a milestone they can't open. It is read off the request, as the model is.
  const milestoneId = await checkedMilestone((given as { milestoneId?: string | null }).milestoneId, projectId => seesTasks(projectId, me))
  const operational = checkedOperational((given as { operational?: unknown }).operational, milestoneId)
  // And its owner, when that isn't who makes it.
  const owner = await checkedNewOwner(args.projectId, (given as { ownerUserId?: unknown }).ownerUserId, me)
  const made = await createTaskRecord({
    ...fields, modelChoice, milestoneId, operational, ...(workspaceId ? { workspaceId } : {}), productIds: given.productIds ?? undefined,
    origin: { ...originByPerson(me), onBehalfOfUserId: owner }, ...(owner === me ? {} : { ownerUnread: true }), by: { userId: me, seesWork, inPerson: true }, parentId,
  })
  if (!parentId) return taskFieldsFor(made, seesWork, me)
  return taskNow(made.id, me)
}

const shownRewording = (args: object): string | undefined => {
  const at = (args as { rewordedAt?: unknown }).rewordedAt
  return typeof at === 'string' ? at : undefined
}

export const updateTask: UpdateTask<
  {
    taskId: string
    title?: string
    description?: string
    assignedAgentId?: string | null
    /** Its agent on the screen (`heldAs`): with another now, nothing is changed. */
    agentSeen?: string
    priority?: string
    labels?: string[]
    modelChoice?: string | null
    /** One of the project's workspaces, or null for none: the task's own folder only. */
    workspaceId?: string | null
  },
  any
> = async (args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  // Wasp hands the operation whatever the request carried: each field is checked, and only these are kept.
  const { taskId, title, description, assignedAgentId, priority, labels } = updateTaskArgs(args)
  // The run state is not an edit: a person changes it by Run, Stop or Dismiss, which say what they do.
  const { projectId, seesWork } = await requireMayPlanTask(taskId, context.user.id, 'Changing this task')
  refuseWorkFields(args, seesWork)
  if (assignedAgentId) await requireAgentOnProject(projectId, assignedAgentId)
  const modelChoice = args.modelChoice === undefined ? undefined : await checkedTaskModel(args.modelChoice, {
    projectId, userId: context.user.id,
    agentId: assignedAgentId ?? (await prisma.task.findUnique({ where: { id: taskId }, select: { assignedAgentId: true } }))?.assignedAgentId,
  })
  const workspaceId = await checkedTaskWorkspace(projectId, args.workspaceId)
  await updateTaskRecord({
    taskId, title, description, assignedAgentId, priority, labels, actor: personActor(context.user.id),
    ...(typeof args.agentSeen === 'string' ? { agentSeen: args.agentSeen } : {}),
    // The change to its words the page showed is hq's own pages' to say, read off the request as the model is.
    by: { userId: context.user.id, seesWork, inPerson: true, rewordedAt: shownRewording(args) },
    ...(modelChoice !== undefined ? { modelChoice } : {}), ...(workspaceId !== undefined ? { workspaceId } : {}),
  })
  return taskNow(taskId, context.user.id)
}

export const runTask: RunTask<{ taskId: string }, void> = async ({ taskId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  await requireTaskAccess(taskId, context.user.id, 'Running this task')
  const task = await context.entities.Task.findUnique({ where: { id: taskId } })
  if (!task) throw new HttpError(404, 'Task not found')
  if (!task.assignedAgentId) throw new HttpError(400, task.assignedUserId ? 'A connected agent has this task, so it can’t be run from here. Choose one of the project’s agents first.' : 'Task has no assigned agent')
  // Running again would be re-blocked at dispatch: only reassigning releases it (adr-0089).
  if (task.runState === 'RUN_BLOCKED' && task.runStateReason === LOST_ACCESS_REASON) {
    throw new HttpError(409, LOST_ACCESS_RUN_REFUSAL)
  }
  // Its answer wakes it: a run started now would leave that answer with no run to take it.
  if (task.runState === 'RUN_BLOCKED' && isAnswerWait(task.runStateReason)) {
    throw new HttpError(409, WAITING_FOR_ANSWER_RUN_REFUSAL)
  }
  const agent = await context.entities.Agent.findUnique({ where: { id: task.assignedAgentId } })
  if (!agent) throw new HttpError(404, 'Assigned agent not found')
  // TaskRunner.runTask claims a queued run, so put it in its agent's line first,
  // started by this person (depth 0, adr-0091): from no run pending, or over a
  // failed or blocked one, which running again clears (spec §6) — never over a
  // run already queued or going.
  const takes = await takenUpBy(task, context.user.id)
  const { count } = await context.entities.Task.updateMany({
    where: { id: taskId, ...RUNNABLE_AGAIN },
    // Pressing Run takes the task up, and whoever presses it has read what it says.
    data: { ...askedToStart('person', personQueuer(context.user.id), 'queued by user'), ...READ_BY_A_MEMBER, ...takes },
  })
  if (count === 0) throw new HttpError(409, 'A run of this task is already queued or under way')
  await recordTakenUp(task.id, task.onBehalfOfUserId, takes)
  await notifyBoardsOfTasks([task.id])
  await ownerHasRead(task.id, context.user.id)
  // Running again replaces a request the last run left unanswered, even while this run waits its turn.
  await replaceTaskRequests(task.id)
  void taskRunner.runTask(task.id, agent, 'person', context.user.id)
}


export const deleteTask: DeleteTask<{ taskId: string }, { id: string }> = async ({ taskId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const { seesWork } = await requireMayPlanTask(taskId, context.user.id, 'Deleting this task')
  if (!seesWork) return deletePlannedTask(taskId)
  await refuseWhileRunning(taskId, 'delete')
  await deleteTaskRecord(taskId)
  return { id: taskId }
}

export const moveTaskToColumn: MoveTaskToColumn<MoveTaskToColumnArgs, TaskFields> = async (args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (typeof args.columnId !== 'string' || !args.columnId) throw new HttpError(400, 'columnId must be the id of a status')
  const { seesWork } = await requireMayPlanTask(args.taskId, context.user.id, 'Changing this task')
  await refuseChangingRuns([args.taskId], { columnId: args.columnId }, seesWork)
  await moveTaskInPlan(args.taskId, { columnId: args.columnId }, personActor(context.user.id))
  return taskNow(args.taskId, context.user.id)
}

export const addAgentToProject: AddAgentToProject<{ projectId: string; agentId: string }, any> = async (args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  await requireMayAssignAgents(args.projectId, context.user.id)
  const agent = await prisma.agent.findUnique({ where: { id: args.agentId }, select: { id: true } })
  if (!agent) throw new HttpError(404, 'Agent not found')
  return addAgentToProjectRecord(args, personActor(context.user.id))
}

/**
 * `openTasksTo` is required — another agent assigned to the project, or null
 * for none — though optional in the type, so a caller that leaves it out is
 * refused here rather than getting a default (every screen reviewed spec §3).
 */
const isIdOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'

export const removeAgentFromProject: RemoveAgentFromProject<
  { projectId: string; agentId: string; openTasksTo?: string | null; newDefaultAgentId?: string | null },
  any
> = async (args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  await requireProjectAdmin(args.projectId, context.user.id, 'Unassigning an agent from this project')
  const { openTasksTo, newDefaultAgentId } = args
  if (!isIdOrNull(openTasksTo)) {
    throw new HttpError(400, 'Say what happens to its open tasks here: another agent in the project, or none')
  }
  if (newDefaultAgentId !== undefined && !isIdOrNull(newDefaultAgentId)) {
    throw new HttpError(400, 'The new default agent is another agent in the project, or none')
  }
  return removeAgentFromProjectRecord({ projectId: args.projectId, agentId: args.agentId, openTasksTo, newDefaultAgentId }, personActor(context.user.id))
}

export const addTaskComment: AddTaskComment<AddTaskCommentArgs & { mentions?: string[] | null }, TaskCommentView> = async (
  args,
  context,
) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const { taskId, content, parentId, mentions } = args
  // A page from before the upgrade saves a conversation's message here by itself. It may hold the work, and everyone who
  // sees the task reads a comment, so a person posts one themselves (adr-0234).
  if ((args as { savedFromConversation?: unknown }).savedFromConversation) throw new HttpError(409, `Load this page again. ${NOTHING_CHANGED}`)
  requireCommentContent(content)
  if (parentId !== undefined && parentId !== null && typeof parentId !== 'string') throw new HttpError(400, 'A reply names the comment it replies to by its id')
  const { seesWork } = await requireMayComment(taskId, context.user.id)
  // A topic they can't read answers as one that isn't there.
  if (!seesWork && parentId) await requireOpenTopic(taskId, parentId)
  const named = mentions == null ? [] : await requireMentions(taskId, context.user.id, seesWork, mentions)
  const comment = await createTaskComment({
    taskId,
    authorType: 'USER',
    userId: context.user.id,
    content,
    mentions: named,
    parentId: parentId ?? undefined,
    open: true,
  })
  return taskCommentView(comment, seesWork, await usernames(named))
}

export { stopTask } from './stopTask'
export { dismissTaskRun } from './dismissTaskRun'
export { archiveTask, unarchiveTask } from './taskArchiveActions'
