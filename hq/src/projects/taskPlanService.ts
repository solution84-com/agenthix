/**
 * A task's plan, its parent and its milestone (adr-0098). A plan is when the work is meant to
 * happen, kept apart from the start time and the runs: **nothing here starts, stops or queues
 * a run**, and no write below touches a start time.
 */
import { notifyMilestones, notifyProjectBoards } from './boardNotify'
import { prisma, HttpError } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import { planDates, refuseInvertedPlan } from './planSpan'
import { recordMilestoneMove } from './planning/milestoneActivity'
import { holdToJoin, holdToLeave, type CheckedMilestoneId } from './planning/milestones'
import { atOnce } from './planning/atOnce'
import { placeUnder, sayPlaced, type CheckedParentId, type Placed } from './planning/parent'
import { recordTaskActivity, type TaskActor } from './taskActivity'
import { heldForWordsBrought } from './taskWords'

export type PlanChange = {
  /** `YYYY-MM-DD`; null clears it. */
  planStart?: string | null
  planFinish?: string | null
  /** The task it is put under (planning/parent.ts); null takes it off its parent. */
  parentId?: CheckedParentId | null
  /** The milestone it is put on (planning/milestones.ts); null takes it off its own. */
  milestoneId?: CheckedMilestoneId | null
}

export function hasPlanChange(change: PlanChange): boolean {
  return ['planStart', 'planFinish', 'parentId', 'milestoneId'].some(k => change[k as keyof PlanChange] !== undefined)
}

/**
 * `actor` omitted: a write of HQ's own (a task created with its plan), which is not in its activity. `staysHere`: see
 * `holdToLeave`. `mover`: the person it is done by or for, whose move onto words they can't see the work of holds it (taskWords.ts).
 */
export async function setTaskPlan(taskId: string, change: PlanChange, actor?: TaskActor, staysHere = false, mover?: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { id: true, projectId: true, planStart: true, planFinish: true },
  })
  if (!task) throw new HttpError(404, 'Task not found')
  const dates = planDates(change)
  refuseInvertedPlan({ planStart: dates.planStart !== undefined ? dates.planStart : task.planStart, planFinish: dates.planFinish !== undefined ? dates.planFinish : task.planFinish })

  const data: Prisma.TaskUncheckedUpdateInput = { ...dates }
  if (change.milestoneId !== undefined) data.milestoneId = change.milestoneId
  // The parent and what the milestone records with the rest, so a refused one leaves the plan as it was.
  let placed: Placed[] = []
  let left: string | null = null
  const result = await atOnce(() => prisma.$transaction(async (tx) => {
    if (change.parentId !== undefined) placed = await placeUnder(tx, [taskId], change.parentId)
    if (change.milestoneId !== undefined) {
      // Held, so the milestone recorded as left is the one it was on when this was written.
      const [now] = await tx.$queryRaw<{ milestoneId: string | null }[]>`SELECT "milestoneId" FROM "Task" WHERE id = ${taskId} FOR NO KEY UPDATE`
      if (!now) throw new HttpError(404, 'Task not found')
      left = now.milestoneId
      if (change.milestoneId !== now.milestoneId) {
        if (change.milestoneId !== null) await holdToJoin(tx, change.milestoneId, [task.projectId])
        // One it has only from what it was under, it leaves with that.
        if (now.milestoneId !== null || change.parentId === undefined) await holdToLeave(tx, [taskId], staysHere)
      }
      await recordMilestoneMove(tx, taskId, now.milestoneId, change.milestoneId, actor ?? null)
    }
    const updated = await tx.task.update({ where: { id: taskId }, data })
    const underNew = placed.length > 0
    await heldForWordsBrought(tx, [taskId], mover, {
      parent: underNew && change.parentId !== null, milestone: underNew || (change.milestoneId !== undefined && change.milestoneId !== left),
    })
    return updated
  }), 'Task not found')
  const fields = (['planStart', 'planFinish', 'milestoneId'] as const).filter(k => change[k] !== undefined) as string[]
  if (placed.length > 0) fields.push('parentId')
  if (actor !== undefined && fields.length > 0) await recordTaskActivity({ taskId, kind: 'EDITED', actor, detail: { fields: [...fields] } })
  await sayPlaced(placed, actor, { said: true })
  await notifyProjectBoards(result.projectId)
  if (change.milestoneId !== undefined && change.milestoneId !== left) await notifyMilestones(left, change.milestoneId)
  triggerSnapshotPush()
  return result
}
