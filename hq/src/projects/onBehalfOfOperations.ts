/**
 * Who a task is done on behalf of, read and changed from the task page
 * (adr-0089, adr-0248). Reading it is for anyone who can see the task. Changing it is for
 * whoever works in the project, and only to someone who does (owner/changeOwner.ts); that is also
 * what releases a task blocked because its person lost access.
 */
import { WORKING_ROLES } from '@agenthix/core'
import { HttpError, prisma } from 'wasp/server'
import { choosesWhoTasksAreFor, requireTaskReader } from './taskAccess'
import { LOST_ACCESS_REASON, personMayPlanInProject, personMayWorkInProject } from './taskOnBehalfOf'
import { requireTaskAccess } from './resourceEntitlement'
import { changeOwner } from './owner/changeOwner'
import { personActor } from './taskActivity'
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

  const [canReassign, mayWork] = await Promise.all([choosesWhoTasksAreFor(projectId, context.user.id), personMayWorkInProject(projectId, task.onBehalfOfUserId)])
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

const CANT_WORK = 'That person can’t work in this project. Nothing was changed.'

async function refuseUnseen(userId: string, me: string): Promise<void> {
  if (userId !== me && !(await prisma.user.findFirst({ where: { id: userId, ...hideOtherVisitors(me) }, select: { id: true } }))) throw new HttpError(400, CANT_WORK)
}

/** The owner of a task being made: who makes it, unless they named somebody else who can work in its project. */
export async function checkedNewOwner(projectId: string, named: unknown, me: string): Promise<string> {
  if (named === undefined || named === null || named === '' || named === me) return me
  if (typeof named !== 'string') throw new HttpError(400, 'ownerUserId must be text')
  await refuseUnseen(named, me)
  if (!(await personMayWorkInProject(projectId, named))) throw new HttpError(400, CANT_WORK)
  return named
}

/** `seen`: its owner as the page showed it, so that a colleague's change is never undone unseen. */
export const setTaskOnBehalfOf = async ({ taskId, userId, seen }: { taskId: string; userId: string; seen?: string }, context: Ctx): Promise<{ ok: true }> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (typeof taskId !== 'string' || !taskId || typeof userId !== 'string' || !userId) throw new HttpError(400, 'Name the task and its owner')
  if (seen !== undefined && typeof seen !== 'string') throw new HttpError(400, 'seen is text')
  const me = context.user.id
  await requireTaskAccess(taskId, me, 'Choosing this task’s owner')
  await refuseUnseen(userId, me)
  await changeOwner({ taskId, toUserId: userId, actor: personActor(me), byUserId: me, seen })
  return { ok: true }
}
