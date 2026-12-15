/**
 * A task's plan, its epic and an epic's milestone, and a project's milestones,
 * for the Timeline tool (every screen reviewed spec §3, adr-0098). Changing a
 * plan is a change to the task, under the rule `updateTask` applies: whoever
 * plans its project (taskAccess.ts).
 */
import { HttpError, prisma } from 'wasp/server'
import type { Milestone, Task } from 'wasp/entities'
import type { TaskFields } from '@agenthix/core'
import { requireMayPlan, requireMayPlanTask, requireSeesTasks, seesTasks } from './taskAccess'
import { plannedTask } from './taskWire'
import { refuseChangingRuns, refuseWorkFields } from './workFields'
import {
  setTaskPlan, listMilestones, milestoneByNumber, createMilestone as createMilestoneRecord, updateMilestone as updateMilestoneRecord,
  deleteMilestone as deleteMilestoneRecord, projectOfMilestone, type PlanChange,
} from './taskPlanService'
import { personActor } from './taskActivity'

type Ctx = { user?: { id: string } | null }

function userOf(context: Ctx): { id: string } {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user
}

export const updateTaskPlan = async (args: { taskId: string } & PlanChange, context: Ctx): Promise<Task | TaskFields> => {
  const user = userOf(context)
  const { seesWork } = await requireMayPlanTask(args.taskId, user.id, 'Changing this task')
  refuseWorkFields(args, seesWork)
  const { taskId, planStart, planFinish, isEpic, epicId, milestoneId } = args
  await refuseChangingRuns([taskId], { isEpic }, seesWork)
  const planned = await setTaskPlan(taskId, { planStart, planFinish, isEpic, epicId, milestoneId }, personActor(user.id))
  return seesWork ? planned : plannedTask(taskId)
}

export type MilestoneView = Milestone & { tasks: Array<{ id: string; number: number; title: string }> }

export const getMilestones = async ({ projectId }: { projectId: string }, context: Ctx): Promise<MilestoneView[]> => {
  const user = userOf(context)
  await requireSeesTasks(projectId, user.id)
  return listMilestones(projectId)
}

const MILESTONE_NOT_FOUND = 'Milestone not found'

/** One milestone opened by its key, `STRAT-14`: a number from the sequence its project's tasks share. */
export const getMilestoneByKey = async (
  { milestoneKey }: { milestoneKey: string }, context: Ctx,
): Promise<MilestoneView & { milestoneKey: string; project: { id: string; key: string; name: string } }> => {
  const user = userOf(context)
  const key = typeof milestoneKey === 'string' ? /^([A-Z]{2,6})-(\d{1,9})$/.exec(milestoneKey) : null
  if (!key) throw new HttpError(400, 'Invalid milestone key format. Expected e.g. DASH-42')
  const project = await prisma.project.findUnique({ where: { key: key[1] }, select: { id: true, key: true, name: true } })
  // As getTaskByKey: no project, one the caller can't see, a number nobody has and a task's number are one answer.
  if (!project || !(await seesTasks(project.id, user.id))) throw new HttpError(404, MILESTONE_NOT_FOUND)
  const milestone = await milestoneByNumber(project.id, Number(key[2]))
  if (!milestone) throw new HttpError(404, MILESTONE_NOT_FOUND)
  return { ...milestone, milestoneKey, project }
}

export const createMilestone = async (
  { projectId, name, date }: { projectId: string; name: string; date: string },
  context: Ctx,
): Promise<Milestone> => {
  await requireMayPlan(projectId, userOf(context).id, 'Adding a milestone to this project')
  return createMilestoneRecord({ projectId, name, date })
}

export const updateMilestone = async (
  { milestoneId, name, date }: { milestoneId: string; name?: string; date?: string },
  context: Ctx,
): Promise<Milestone> => {
  const user = userOf(context)
  await requireMayPlan(await projectOfMilestone(milestoneId), user.id, 'Changing this milestone', MILESTONE_NOT_FOUND)
  return updateMilestoneRecord({ milestoneId, name, date })
}

export const deleteMilestone = async ({ milestoneId }: { milestoneId: string }, context: Ctx): Promise<Milestone> => {
  const user = userOf(context)
  await requireMayPlan(await projectOfMilestone(milestoneId), user.id, 'Deleting this milestone', MILESTONE_NOT_FOUND)
  return deleteMilestoneRecord(milestoneId)
}
