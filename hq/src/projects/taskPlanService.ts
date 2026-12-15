/**
 * A task's plan, its epic and an epic's milestone, and a project's milestones
 * (adr-0098). A plan is when the work is meant to happen, kept apart from the
 * start time and the runs: **nothing here starts or queues a run**, and no write
 * below touches a start time; a task made an epic leaves its agent's line, as an
 * epic is never run, and moves to the Epic type in the same state.
 */
import { notifyProjectBoards } from './boardNotify'
import { prisma, HttpError } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import { planDates, refuseEpicRules, refuseInvertedPlan } from './planSpan'
import { nextPlaceNumber } from './placeNumber'
import { recordTaskActivity, type TaskActor } from './taskActivity'
import { placeForBuiltInType, RUNNING_TASK_NOT_EPIC } from './taskPlace'
import { withdrawPendingRun } from './taskRunMoves'

export type PlanChange = {
  /** `YYYY-MM-DD`; null clears it. */
  planStart?: string | null
  planFinish?: string | null
  isEpic?: boolean
  /** The epic it belongs to; null takes it out of one. */
  epicId?: string | null
  /** An epic's milestone; null clears it. */
  milestoneId?: string | null
}

export function hasPlanChange(change: PlanChange): boolean {
  return ['planStart', 'planFinish', 'isEpic', 'epicId', 'milestoneId'].some(k => change[k as keyof PlanChange] !== undefined)
}

/** `actor` omitted: a write of HQ's own (a task created with its plan), which is not in its activity. */
export async function setTaskPlan(taskId: string, change: PlanChange, actor?: TaskActor) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { id: true, projectId: true, state: true, runState: true, type: { select: { kind: true } }, parentId: true, milestoneId: true, planStart: true, planFinish: true, assignedAgentId: true, _count: { select: { subtasks: true } } },
  })
  if (!task) throw new HttpError(404, 'Task not found')
  const taskIsEpic = task.type?.kind === 'EPIC'
  const dates = planDates(change)
  refuseInvertedPlan({ planStart: dates.planStart !== undefined ? dates.planStart : task.planStart, planFinish: dates.planFinish !== undefined ? dates.planFinish : task.planFinish })

  // undefined leaves it as it is, null clears it, an id must name one.
  let epic: { id: string; projectId: string; isEpic: boolean } | null | undefined = change.epicId === undefined ? undefined : null
  if (change.epicId) {
    const found = await prisma.task.findUnique({ where: { id: change.epicId }, select: { id: true, projectId: true, type: { select: { kind: true } } } })
    if (!found) throw new HttpError(404, 'Epic not found')
    epic = { id: found.id, projectId: found.projectId, isEpic: found.type?.kind === 'EPIC' }
  }
  let milestone: { projectId: string } | null | undefined = change.milestoneId === undefined ? undefined : null
  if (change.milestoneId) {
    milestone = await prisma.milestone.findUnique({ where: { id: change.milestoneId }, select: { projectId: true } })
    if (!milestone) throw new HttpError(404, 'Milestone not found')
  }
  refuseEpicRules(
    { id: task.id, projectId: task.projectId, isEpic: taskIsEpic, epicId: task.parentId, hasTasks: task._count.subtasks > 0, assignedAgentId: task.assignedAgentId },
    { isEpic: change.isEpic, epic, milestone },
  )

  const becomesEpic = change.isEpic === true && !taskIsEpic
  if (becomesEpic && task.runState === 'RUN_ACTIVE') throw new HttpError(409, RUNNING_TASK_NOT_EPIC)

  const data: Prisma.TaskUncheckedUpdateInput = { ...dates }
  // The argument is deprecated: an epic is a task of the type Epic (spec D12), so it moves the type, keeping its state.
  if (change.isEpic !== undefined && change.isEpic !== taskIsEpic) {
    Object.assign(data, await placeForBuiltInType(task.projectId, change.isEpic ? 'EPIC' : 'TASK', task.state))
  }
  if (change.epicId !== undefined) data.parentId = change.epicId
  if (change.milestoneId !== undefined) data.milestoneId = change.milestoneId
  // A task that stops being an epic keeps no milestone: only an epic has one.
  if (change.isEpic === false) data.milestoneId = null
  const result = await prisma.task.update({ where: { id: taskId }, data })
  // An epic is never run: a run waiting in its agent's line is taken out of it.
  if (becomesEpic) await withdrawPendingRun(taskId)
  const fields = (['planStart', 'planFinish', 'isEpic', 'epicId', 'milestoneId'] as const).filter(k => change[k] !== undefined)
  if (actor !== undefined && fields.length > 0) await recordTaskActivity({ taskId, kind: 'EDITED', actor, detail: { fields: [...fields] } })
  await notifyProjectBoards(result.projectId)
  triggerSnapshotPush()
  return result
}

// ── Milestones ────────────────────────────────────────────────────────────────

function milestoneName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new HttpError(400, 'A milestone needs a name')
  if (trimmed.length > 200) throw new HttpError(400, "A milestone's name is at most 200 characters")
  return trimmed
}

function milestoneDate(date: string): Date {
  const { planStart } = planDates({ planStart: date })
  return planStart!
}

/** What is due for it in its own project: what is elsewhere is not its readers' to see here (access.md A12, A14). */
const milestoneInclude = (projectId: string) => ({ tasks: { where: { projectId }, select: { id: true, number: true, title: true } } }) satisfies Prisma.MilestoneInclude

export async function listMilestones(projectId: string) {
  const milestones = await prisma.milestone.findMany({
    where: { projectId },
    orderBy: [{ date: 'asc' }, { number: 'asc' }],
    include: milestoneInclude(projectId),
  })
  return milestones
}

export async function milestoneByNumber(projectId: string, number: number) {
  return prisma.milestone.findUnique({ where: { projectId_number: { projectId, number } }, include: milestoneInclude(projectId) })
}

export async function createMilestone(params: { projectId: string; name: string; date: string }) {
  const { projectId } = params
  const data = { projectId, name: milestoneName(params.name), date: milestoneDate(params.date) }
  return prisma.$transaction(async tx => tx.milestone.create({ data: { ...data, number: await nextPlaceNumber(tx, projectId) } }))
}

export async function updateMilestone(params: { milestoneId: string; name?: string; date?: string }) {
  const data: Prisma.MilestoneUpdateInput = {}
  if (params.name !== undefined) data.name = milestoneName(params.name)
  if (params.date !== undefined) data.date = milestoneDate(params.date)
  return prisma.milestone.update({ where: { id: params.milestoneId }, data })
}

/** What was due for it stays, due for no milestone. */
export async function deleteMilestone(milestoneId: string) {
  return prisma.milestone.delete({ where: { id: milestoneId } })
}

export async function projectOfMilestone(milestoneId: string): Promise<string> {
  const m = await prisma.milestone.findUnique({ where: { id: milestoneId }, select: { projectId: true } })
  if (!m) throw new HttpError(404, 'Milestone not found')
  return m.projectId
}
