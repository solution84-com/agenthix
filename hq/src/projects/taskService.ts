/**
 * Task Service
 * ============
 * Pure business logic for tasks: listing, creation, edits and deletion. A task
 * is on no board (adr-0176): its place is its type's column, which taskPlace.ts
 * writes and taskColumnService.ts moves. No auth, no HTTP. Re-exported from
 * `projectService`.
 */
import { prisma } from 'wasp/server'
import { HttpError } from 'wasp/server'
import { Prisma, type TaskPriority, type TaskExecutionState, type TaskRunState, type TaskState } from '@prisma/client'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import { type TaskOrigin } from './taskOnBehalfOf'
import { assignTask } from './holder/assign'
import { columnsOf, type Holder } from './holder/holder'
import { readByEditing, rewordedBy, type TaskEditor } from './taskWords'
import { taskDeleted } from '../conversations/taskThread/lifecycle'
import { deleteTaskSessionsOnSites } from '../sessions/taskSessionDeletion'
import { resolveSiteIdForTask } from '../agents/dispatchSiteResolution'
import { leaveRoomsNoLongerAllowed } from '../server/roomAccess'
import { actorOf, changedFields, recordTaskActivity, type TaskActor } from './taskActivity'
import { withExecutionState } from './executionState'
import { nextPlaceNumber } from './placeNumber'
import { placeData, rankAtEnd, resolveNewTaskPlace } from './taskPlace'
import { notifyBoardsOfTasks, notifyMilestones } from './boardNotify'
import { deletedTaskNotices } from '../notifications/taskNotices'
import { clearQuestionNotices } from '../questions/notice'
import { TASK_KIND_INCLUDE } from './taskWire'
import { recordMilestoneMove } from './planning/milestoneActivity'
import { checkedOperational, holdToJoin, type CheckedMilestoneId } from './planning/milestones'
import { atOnce } from './planning/atOnce'
import { lockParents, PARENT_NOT_FOUND, placeUnder, sayPlaced, type CheckedParentId, type Placed } from './planning/parent'
import { checkedTaskProducts, defaultTaskProducts, writeTaskProducts } from '../products/projectProducts'

export { archiveTask, unarchiveTask } from './taskArchive'

// ── Tasks ─────────────────────────────────────────────────────────────────────

export async function getTask(taskId: string) {
  return prisma.task.findUnique({
    where: { id: taskId },
    include: {
      sprint:  { select: { id: true, number: true, name: true, startDate: true, finishDate: true, finishedAt: true } },
      project: { select: { name: true, key: true } },
    },
  })
}

/**
 * `project` is required, not optional: an agent's queue spans every project it
 * is assigned in, so the caller must say which of them the reader may see —
 * `undefined` only for a reader entitled to all of them.
 */
export async function listAgentTasks(agentId: string, project: Prisma.ProjectWhereInput | undefined) {
  return prisma.task.findMany({
    where: {
      assignedAgentId: agentId, runState: 'RUN_QUEUED', state: { not: 'BACKLOG' },
      ...(project ? { project } : {}),
    },
    orderBy: { createdAt: 'desc' },
  })
}

export async function createTask(params: {
  title: string
  projectId: string
  assignedAgentId?: string
  /** Its agent from the start, where that may be a connected one: already checked (holder/access.ts). */
  holder?: Holder
  description?: string
  labels?: string[]
  priority?: string
  /** The model its runs name (`<providerId>/<model>`), already checked; null follows the default. */
  modelChoice?: string | null
  /** The workspace its work is done in, already checked (branches/taskWorkspace.ts); null for none: the task's own folder only. */
  workspaceId?: string | null
  /** Who the task is done on behalf of (adr-0089), and who made it. */
  origin: TaskOrigin
  /** Somebody else chose its owner, who hasn't read it yet (owner/changeOwner.ts). */
  ownerUnread?: boolean
  /** Who made it, where they may be someone who can't see the work: its words then wait for a member to read them. */
  by?: TaskEditor
  /** One of the project's task types (adr-0174); omitted: Task. */
  typeId?: string | null
  /** One of the type's columns; omitted: the type's default column for `state`, or for Backlog. */
  columnId?: string | null
  state?: TaskState | null
  /** What it is put on from the start (planning/milestones.ts). */
  milestoneId?: CheckedMilestoneId | null
  /** Made operational, so with no milestone of its own. */
  operational?: boolean
  /** The products it is for, unchecked: each its project names or one under it. Omitted: the project's one product, when it names exactly one. */
  productIds?: unknown
  /** The task it is made under, already checked; asked again as it is made, so a refusal leaves no task behind. */
  parentId?: CheckedParentId | null
}) {
  const { priority, labels, origin, by, holder, typeId, columnId, state, productIds: namedProducts, parentId, operational, ...rest } = params
  const isOperational = checkedOperational(operational, params.milestoneId)
  const place = await resolveNewTaskPlace(params.projectId, { typeId, columnId, state })

  let placed: Placed[] = []
  const make = () => prisma.$transaction(async (tx) => {
    // The parents' lock comes before every other (atOnce.ts).
    if (parentId) await lockParents(tx)
    // A new task goes last in the project's order (N2). The number takes the order lock, so of two made at once the
    // second waits, and neither a number nor a rank is taken twice.
    const number = await nextPlaceNumber(tx, params.projectId)
    // Under the same lock as the project's products (holdProjectProducts), so none is taken off as this one names it.
    const productIds = (await checkedTaskProducts(params.projectId, namedProducts, tx)) ?? await defaultTaskProducts(params.projectId, tx)
    const rank = await rankAtEnd(tx, params.projectId)
    if (params.milestoneId) await holdToJoin(tx, params.milestoneId, [params.projectId])
    const made = await tx.task.create({
      data: {
        ...rest,
        ...(holder !== undefined ? columnsOf(holder) : {}),
        ...placeData(place.column),
        rank,
        ...(isOperational ? { operationalSince: new Date() } : {}),
        priority:       (priority?.toUpperCase() as TaskPriority | undefined) ?? 'MEDIUM',
        labels:         labels ?? [],
        runState: 'RUN_NONE',
        onBehalfOfUserId: origin.onBehalfOfUserId,
        ...(by && !by.seesWork ? rewordedBy(by) : {}),
        number,
      },
      include: TASK_KIND_INCLUDE,
    })
    await recordMilestoneMove(tx, made.id, null, made.milestoneId, actorOf(origin.queuer))
    await writeTaskProducts(tx, made.id, productIds)
    if (parentId) placed = await placeUnder(tx, [made.id], parentId)
    return made
  })
  // Made under a parent, it is a change of a plan like any other, asked again when Postgres ends it in a deadlock.
  const task = parentId ? await atOnce(make, PARENT_NOT_FOUND) : await make()
  await recordTaskActivity({ taskId: task.id, kind: 'CREATED', actor: actorOf(origin.queuer) })
  await notifyBoardsOfTasks([task.id])
  await notifyMilestones(task.milestoneId)
  // The parent's boards: its count of subtasks changed. The task's own line is its CREATED.
  await sayPlaced(placed, undefined, { said: true })

  // No column starts work (adr-0175): a new task waits until someone starts it.
  triggerSnapshotPush()
  return task
}

export async function updateTask(params: {
  taskId: string
  title?: string
  description?: string
  /** Its agent, or null for none: the change `assignTask` makes. */
  assignedAgentId?: string | null
  /** Its agent when whoever changes it last looked (`heldAs`). */
  agentSeen?: string
  priority?: string
  labels?: string[]
  modelChoice?: string | null
  /** The workspace its work is done in, already checked (branches/taskWorkspace.ts); null for none: the task's own folder only. */
  workspaceId?: string | null
  /** System use only (a person's Stop, putting a run state back): agents and the person's edit never set it. */
  runState?: TaskRunState
  runStateReason?: string | null
  /** Who made the edit, for the task's activity; a system write (a run state put back) names no one and records nothing. */
  actor?: TaskActor
  /** Who the edit is by or for, where a person is behind it: its words are read, or wait to be (`taskWords.ts`), and an
   * agent given to the task takes it up for them. */
  by?: TaskEditor
}) {
  const { taskId, priority, actor, by, assignedAgentId, agentSeen, ...rest } = params
  // First, since it is what a change is most often refused for.
  if (assignedAgentId !== undefined) {
    await assignTask({ taskId, to: assignedAgentId ? { kind: 'agent', agentId: assignedAgentId } : null, seen: agentSeen, actor: actor ?? null, by })
  }
  const edit = { title: params.title, description: params.description, priority: priority?.toUpperCase(), labels: params.labels, modelChoice: params.modelChoice, workspaceId: params.workspaceId }
  const recorded = actor !== undefined
  const before = recorded || by
    ? await prisma.task.findUnique({ where: { id: taskId }, select: { title: true, description: true, priority: true, labels: true, modelChoice: true, workspaceId: true } })
    : null
  const changesWords = before !== null && changedFields(before, { title: params.title, description: params.description, labels: params.labels }).length > 0
  const result = await prisma.task.update({
    where: { id: taskId },
    data: {
      ...rest,
      ...(changesWords ? rewordedBy(by) : {}),
      ...(params.runState !== undefined && withExecutionState({ runState: params.runState, runStateReason: params.runStateReason })),
      ...(priority !== undefined && { priority: priority.toUpperCase() as any }),
    } as any,
  })
  if (params.runState !== undefined) await notifyBoardsOfTasks([taskId])
  if (changesWords) await readByEditing(taskId, by)

  triggerSnapshotPush()
  if (before && recorded) {
    const fields = changedFields(before, edit)
    if (fields.length > 0) await recordTaskActivity({ taskId, kind: 'EDITED', actor: actor ?? null, detail: { fields } })
  }

  return result
}

/**
 * Deletes a task, and its conversation with it (`taskSessionDeletion.ts`): on the site first, then hq's copy in the
 * same transaction as the task, so nothing of it is left to read. Anyone still in its rooms leaves them.
 */
export async function deleteTask(taskId: string) {
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { number: true, project: { select: { key: true } } } })
  if ((await prisma.agentSession.count({ where: { taskId } })) > 0) {
    const fallbackSiteId = await resolveSiteIdForTask(taskId).catch(() => null)
    await deleteTaskSessionsOnSites({ taskId }, fallbackSiteId)
  }
  // What its runs asked and nobody has answered is withdrawn with it: no run is left to be given the answer.
  const asked = { taskId, askedByAgentId: { not: null }, state: 'OPEN' as const }
  const now = new Date()
  // Its runs' results are kept as long as the task, and go with it.
  const [questions, , , , result] = await atOnce(() => prisma.$transaction([
    prisma.question.findMany({ where: asked, select: { id: true } }),
    prisma.question.updateMany({ where: asked, data: { state: 'WITHDRAWN', withdrawnReason: 'Its task was deleted', settledAt: now, readBackAt: now } }),
    prisma.agentSession.deleteMany({ where: { taskId } }),
    prisma.runResult.deleteMany({ where: { taskId } }),
    prisma.task.delete({ where: { id: taskId } }),
  ]), 'Task not found')
  await taskDeleted(taskId)
  await clearQuestionNotices(questions.map(q => q.id))
  if (task) await deletedTaskNotices(taskId, `${task.project.key}-${task.number}`)
  triggerSnapshotPush()
  void leaveRoomsNoLongerAllowed()
  return result
}
