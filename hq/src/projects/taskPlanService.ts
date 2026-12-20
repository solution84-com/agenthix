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
import { checkedOperational, holdToJoin, holdToLeave, type CheckedMilestoneId } from './planning/milestones'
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
  /** True makes it operational, which takes its own milestone off; false, or a milestone or null for one, makes it not. */
  operational?: boolean
}

export function hasPlanChange(change: PlanChange): boolean {
  return ['planStart', 'planFinish', 'parentId', 'milestoneId', 'operational'].some(k => change[k as keyof PlanChange] !== undefined)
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

  const operational = checkedOperational(change.operational, change.milestoneId)
  // Choosing one of the three, a milestone, operational or neither, is leaving the other two.
  const milestoneId = operational ? null : change.milestoneId
  const data: Prisma.TaskUncheckedUpdateInput = { ...dates }
  // The parent and what the milestone records with the rest, so a refused one leaves the plan as it was.
  let placed: Placed[] = []
  let left: string | null = null
  let turned = false
  const result = await atOnce(() => prisma.$transaction(async (tx) => {
    if (change.parentId !== undefined) placed = await placeUnder(tx, [taskId], change.parentId)
    if (milestoneId !== undefined || operational !== undefined) {
      // Held, so the milestone recorded as left is the one it was on when this was written.
      const [now] = await tx.$queryRaw<{ milestoneId: string | null; operationalSince: Date | null }[]>`SELECT "milestoneId", "operationalSince" FROM "Task" WHERE id = ${taskId} FOR NO KEY UPDATE`
      if (!now) throw new HttpError(404, 'Task not found')
      left = now.milestoneId
      const to = milestoneId === undefined ? now.milestoneId : milestoneId
      turned = (now.operationalSince !== null) !== (operational ?? false)
      if (to !== now.milestoneId || (turned && operational)) {
        if (to !== null && to !== now.milestoneId) await holdToJoin(tx, milestoneId!, [task.projectId])
        // One it has only from what it was under, it leaves with that: so not where the parent named is the one it has.
        if (now.milestoneId !== null || placed.length === 0) await holdToLeave(tx, [taskId], staysHere)
      }
      await recordMilestoneMove(tx, taskId, now.milestoneId, to, actor ?? null)
      data.milestoneId = to
      // One that is already stays so since when it was.
      data.operationalSince = operational ? now.operationalSince ?? new Date() : null
    }
    const updated = await tx.task.update({ where: { id: taskId }, data })
    const underNew = placed.length > 0
    await heldForWordsBrought(tx, [taskId], mover, {
      parent: underNew && change.parentId !== null, milestone: underNew || turned || (milestoneId !== undefined && milestoneId !== left),
    })
    return updated
  }), 'Task not found')
  const fields = (['planStart', 'planFinish'] as const).filter(k => change[k] !== undefined) as string[]
  if (turned) fields.push('operational')
  // Where it became operational, or stopped, that line says it; its milestone's own change is said beside it only if it had one.
  if (milestoneId !== undefined && (milestoneId !== left || (change.milestoneId !== undefined && !turned))) fields.push('milestoneId')
  if (placed.length > 0) fields.push('parentId')
  if (actor !== undefined && fields.length > 0) await recordTaskActivity({ taskId, kind: 'EDITED', actor, detail: { fields: [...fields] } })
  await sayPlaced(placed, actor, { said: true })
  await notifyProjectBoards(result.projectId)
  if (milestoneId !== undefined && milestoneId !== left) await notifyMilestones(left, milestoneId)
  triggerSnapshotPush()
  return result
}
