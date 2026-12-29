/**
 * Applies where a departing person's open tasks go in one project (every
 * screen reviewed spec §3, People; adr-0089): handed to another member, or
 * left waiting, blocked until someone takes them on. A run in progress is not
 * stopped either way; it keeps its person, so what it asks of hq from then on
 * is refused as theirs. Their routines there pause, as on any loss of
 * access, until a project admin takes them over.
 *
 * `checkOpenTasksDestination` runs before the person leaves, so a refused
 * choice changes nothing; `handOverOpenTasks` after, once they are gone.
 */
import { notifyProjectBoards } from './boardNotify'
import { withExecutionState } from './executionState'
import { HttpError, prisma } from 'wasp/server'
import { mayWorkInProject } from './membership'
import { isActivePerson } from '../server/identity/people'
import { personActor, recordTaskActivity } from './taskActivity'
import { ownedBy, ownerChanged, starterLeft } from './owner/changeOwner'
import { blockTasksForLostAccess } from './lossOfAccess'
import { LOST_ACCESS_REASON } from './taskOnBehalfOf'
import { pauseRoutinesForLostAccess } from '../automation/routines'
import { releaseConnectionsOf } from './holder/assign'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import type { OpenTasksDestination } from './openTasksDestination'
import { sendBackUnseen } from '../questions/unseen'

/** A task still to be done: not finished and not archived. */
export const OPEN_TASK = { archived: false, state: { not: 'DONE' as const } }

/** How many open tasks are done on this person's behalf, by project. */
export async function openTaskCountsOf(userId: string, projectIds?: string[]): Promise<Map<string, number>> {
  const groups = await prisma.task.groupBy({
    by: ['projectId'],
    where: { ...OPEN_TASK, onBehalfOfUserId: userId, ...(projectIds ? { projectId: { in: projectIds } } : {}) },
    _count: { _all: true },
  })
  return new Map(groups.map(g => [g.projectId, g._count._all]))
}

export async function checkOpenTasksDestination(
  projectId: string,
  fromUserId: string,
  destination: OpenTasksDestination,
): Promise<void> {
  if (destination.kind === 'wait') return
  if (destination.userId === fromUserId) throw new HttpError(400, 'Their open tasks must go to someone else')
  if (!(await isActivePerson(destination.userId)) || !(await mayWorkInProject(projectId, destination.userId))) {
    throw new HttpError(400, 'Their open tasks can only go to someone who works in this project, not a Viewer')
  }
}

type HandOver = { projectId: string; fromUserId: string; destination: OpenTasksDestination; actorId: string }

/** Their open tasks go where they go; then what agents asked them, if they no longer see the project, goes back. */
export async function handOverOpenTasks(args: HandOver): Promise<{ moved: number; waiting: number }> {
  const done = await moveOpenTasks(args)
  await sendBackUnseen({ projectId: args.projectId, forUserId: args.fromUserId })
  return done
}

async function moveOpenTasks(args: HandOver): Promise<{ moved: number; waiting: number }> {
  const { projectId, fromUserId, destination, actorId } = args
  await releaseConnectionsOf(projectId, fromUserId)
  // A run they started on someone else's task goes back to being that task's person's.
  await starterLeft({ projectId, runOnBehalfOfUserId: fromUserId, onBehalfOfUserId: { not: fromUserId } })
  if (destination.kind === 'wait') {
    const waiting = await blockTasksForLostAccess({ projectId, onBehalfOfUserId: fromUserId }, { stopActiveRuns: false })
    return { moved: 0, waiting }
  }

  await pauseRoutinesForLostAccess({ projectId, onBehalfOfUserId: fromUserId })
  const tasks = await prisma.task.findMany({
    where: { ...OPEN_TASK, projectId, onBehalfOfUserId: fromUserId },
    select: { id: true, projectId: true, runState: true, runStateReason: true },
  })
  if (tasks.length === 0) return { moved: 0, waiting: 0 }
  const blockedForLostAccess = tasks.filter(t => t.runState === 'RUN_BLOCKED' && t.runStateReason === LOST_ACCESS_REASON)
  await prisma.$transaction([
    prisma.task.updateMany({
      where: { id: { in: tasks.map(t => t.id) } },
      data: ownedBy(destination.userId, actorId),
    }),
    // Theirs alone: a start somebody else made stays that person's.
    prisma.task.updateMany({ where: { id: { in: tasks.map(t => t.id) }, runOnBehalfOfUserId: fromUserId }, data: { runOnBehalfOfUserId: null } }),
    // Released to no run pending, as choosing someone else on a task does (onBehalfOfOperations.ts).
    prisma.task.updateMany({
      where: { id: { in: blockedForLostAccess.map(t => t.id) } },
      data: withExecutionState({ runState: 'RUN_NONE', runStateReason: null }),
    }),
  ])
  await recordTaskActivity(tasks.map(t => ownerChanged(t.id, fromUserId, destination.userId, personActor(actorId))))
  await notifyProjectBoards(tasks.map(t => t.projectId))
  triggerSnapshotPush()
  return { moved: tasks.length, waiting: 0 }
}
