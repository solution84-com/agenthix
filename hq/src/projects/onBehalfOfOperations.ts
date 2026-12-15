/**
 * Who a task is done on behalf of, read and changed from the task page
 * (adr-0089). Reading it is for anyone who can see the task. Changing it is a
 * project admin's, and only to someone who can reach the project; that is also
 * what releases a task blocked because its person lost access.
 */
import { WORKING_ROLES } from '@agenthix/core'
import { notifyProjectBoards } from './boardNotify'
import { withExecutionState } from './executionState'
import { HttpError, prisma } from 'wasp/server'
import { isProjectClosed } from './closedProject'
import { projectRole, requireProjectAdmin } from './membership'
import { requireTaskReader } from './taskAccess'
import { createTaskComment } from './taskStateService'
import { LOST_ACCESS_REASON, personMayPlanInProject, personMayWorkInProject } from './taskOnBehalfOf'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import { ACTIVE_PERSON, peopleByIds } from '../server/identity/people'
import { hideOtherVisitors } from '../demo/visitors'

type Ctx = { user?: { id: string } | null }

export type PersonRef = {
  userId: string
  /** The person's name as shown (`personSummary.ts`): "Former member" once erased. */
  username: string | null
}

export type TaskOnBehalfOf = {
  /** `mayWork`: whether work may be done for them here now, as every start asks. */
  onBehalfOf: PersonRef & { hasAccess: boolean; mayWork: boolean }
  queuedBy:
    | { kind: 'person'; person: PersonRef }
    | { kind: 'agent'; agentId: string; agentName: string | null; agentHandle: string | null; sessionId: string | null }
    | null
  blockedForLostAccess: boolean
  canReassign: boolean
  /** The people it may be given to — only for someone who may reassign it. */
  candidates: PersonRef[]
}

/** Each person's name as shown, by id — the shared rule (server/identity/people.ts). */
export async function usernames(userIds: string[]): Promise<Map<string, string>> {
  const people = await peopleByIds(userIds)
  return new Map([...people].map(([id, p]) => [id, p.name]))
}

/** Everyone who may act in the project: its Admins and Members (adr-0102), without anyone who has left. */
export async function entitledPeople(projectId: string, viewerId?: string): Promise<PersonRef[]> {
  const rows = await prisma.projectMember.findMany({
    // Nobody else has work done on their behalf.
    where: { projectId, user: { ...ACTIVE_PERSON, ...hideOtherVisitors(viewerId) }, role: { in: [...WORKING_ROLES] } },
    select: { userId: true },
  })
  const ids = rows.map(m => m.userId)
  const names = await usernames(ids)
  return ids
    .map(userId => ({ userId, username: names.get(userId) ?? null }))
    .sort((a, b) => (a.username ?? '').localeCompare(b.username ?? ''))
}

/** Its admin may choose someone else, as `requireProjectAdmin` decides: never in a closed project, where nothing changes. */
async function mayReassign(projectId: string, userId: string): Promise<boolean> {
  return (await projectRole(projectId, userId)) === 'ADMIN' && !(await isProjectClosed(projectId))
}

export const getTaskOnBehalfOf = async ({ taskId }: { taskId: string }, context: Ctx): Promise<TaskOnBehalfOf | null> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (!taskId) return null
  const { projectId, seesWork } = await requireTaskReader(taskId, context.user.id)
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      onBehalfOfUserId: true, queuedByUserId: true, queuedByAgentId: true, queuedBySessionId: true,
      runState: true, runStateReason: true,
    },
  })
  if (!task) throw new HttpError(404, 'Task not found')

  const names = await usernames([task.onBehalfOfUserId, ...(task.queuedByUserId ? [task.queuedByUserId] : [])])
  const person = (userId: string): PersonRef => ({ userId, username: names.get(userId) ?? null })

  // Who it is for, and nothing of its runs (access.md A7).
  if (!seesWork) {
    return { onBehalfOf: { ...person(task.onBehalfOfUserId), hasAccess: true, mayWork: true }, queuedBy: null, blockedForLostAccess: false, canReassign: false, candidates: [] }
  }

  let queuedBy: TaskOnBehalfOf['queuedBy'] = null
  if (task.queuedByUserId) {
    queuedBy = { kind: 'person', person: person(task.queuedByUserId) }
  } else if (task.queuedByAgentId) {
    const agent = await prisma.agent.findUnique({ where: { id: task.queuedByAgentId }, select: { name: true, handle: true } })
    queuedBy = {
      kind: 'agent', agentId: task.queuedByAgentId, agentName: agent?.name ?? null,
      agentHandle: agent?.handle ?? null, sessionId: task.queuedBySessionId,
    }
  }

  const [canReassign, mayWork] = await Promise.all([mayReassign(projectId, context.user.id), personMayWorkInProject(projectId, task.onBehalfOfUserId)])
  return {
    onBehalfOf: {
      ...person(task.onBehalfOfUserId), mayWork,
      // A Planner's own task is theirs until a member takes it up: nobody lost anything.
      hasAccess: mayWork || (await personMayPlanInProject(projectId, task.onBehalfOfUserId)),
    },
    queuedBy,
    blockedForLostAccess: task.runState === 'RUN_BLOCKED' && task.runStateReason === LOST_ACCESS_REASON,
    canReassign,
    candidates: canReassign ? await entitledPeople(projectId, context.user.id) : [],
  }
}

export const setTaskOnBehalfOf = async (
  { taskId, userId }: { taskId: string; userId: string },
  context: Ctx,
): Promise<{ ok: true }> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { projectId: true, onBehalfOfUserId: true, runState: true, runStateReason: true },
  })
  if (!task) throw new HttpError(404, 'Task not found')
  await requireProjectAdmin(task.projectId, context.user.id, 'Choosing who this task is done on behalf of')
  if (!(await personMayWorkInProject(task.projectId, userId))) {
    throw new HttpError(400, 'That person cannot work in this project')
  }

  const releases = task.runState === 'RUN_BLOCKED' && task.runStateReason === LOST_ACCESS_REASON
  if (task.onBehalfOfUserId === userId && !releases) return { ok: true }

  // Released to no run pending (RUN_NONE), not back to the queue: the new person has not yet chosen
  // to run it, so a person queues or runs it again.
  await prisma.task.update({
    where: { id: taskId },
    data: {
      onBehalfOfUserId: userId,
      ...(releases ? withExecutionState({ runState: 'RUN_NONE', runStateReason: null }) : {}),
    },
  })
  const name = (await usernames([userId])).get(userId) ?? userId
  await createTaskComment({
    taskId,
    authorType: 'USER',
    userId: context.user.id,
    content: `This task is now done on behalf of ${name}.`,
  })
  await notifyProjectBoards(task.projectId)
  triggerSnapshotPush()
  return { ok: true }
}
