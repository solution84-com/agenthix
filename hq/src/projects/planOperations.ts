/**
 * A task's plan, its parent and its milestone (every screen reviewed spec §3, adr-0098).
 * Changing a plan is a change to the task, under the rule `updateTask` applies: whoever
 * plans its project (taskAccess.ts). Its parent and its milestone may be any they can
 * open, in any project (access.md A15).
 */
import { HttpError } from 'wasp/server'
import type { TaskFields } from '@agenthix/core'
import { requireMayPlanTask, seesTasks } from './taskAccess'
import { checkedMilestone } from './planning/milestones'
import { checkedParent } from './planning/parent'
import { taskNow } from './taskWire'
import { refuseWorkFields } from './workFields'
import { setTaskPlan, type PlanChange } from './taskPlanService'
import { personActor } from './taskActivity'

type Ctx = { user?: { id: string } | null }

function userOf(context: Ctx): { id: string } {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user
}

export const updateTaskPlan = async (args: { taskId: string; parentId?: string | null; milestoneId?: string | null } & Omit<PlanChange, 'parentId' | 'milestoneId'>, context: Ctx): Promise<TaskFields> => {
  const user = userOf(context)
  const { seesWork } = await requireMayPlanTask(args.taskId, user.id, 'Changing this task')
  refuseWorkFields(args, seesWork)
  const { taskId, planStart, planFinish, operational } = args
  const parentId = await checkedParent(args.parentId, projectId => seesTasks(projectId, user.id), { taskIds: [taskId] })
  const milestoneId = await checkedMilestone(args.milestoneId, projectId => seesTasks(projectId, user.id), taskId)
  await setTaskPlan(taskId, { planStart, planFinish, parentId, milestoneId, operational }, personActor(user.id), false, user.id)
  return taskNow(taskId, user.id)
}
