/**
 * change_tasks — the same change to several tasks of one project, as the Tasks screen's actions on ticked tasks make
 * it (spec T4, the phone's selection mode): to a task state, into a sprint or out of one, under a parent, to an agent, or
 * archived. A sprint is planned for all of them at once, or for none; every other change is made task by task, and the
 * answer names the tasks it did not reach and why. Nothing here starts, stops or queues a run.
 */
import { prisma } from 'wasp/server'
import { CHANGE_TASKS_MAX } from '@agenthix/core'
import type { TaskState } from '@prisma/client'
import { ControlPlaneError, type CallerContext } from './types'
import { requireProjectEntitlement } from './authorize'
import { callerActor } from './runOnBehalfOf'
import { asControlPlane } from './asControlPlane'
import { keyReaderOf, taskIdFor } from './taskKey'
import { parentIdOf } from './taskToolShapes'
import { editorOfCall } from './taskWriteOps'
import { applyArchived, applyPlace, applySprint, refusalAfter } from './taskToolWrites'
import { updateTask } from '../../projects/projectService'
import { setTaskPlan } from '../../projects/taskPlanService'
import { refuseChangingRuns, refuseWorkFields } from '../../projects/workFields'
import { requireAgentOnProject } from '../../projects/resourceEntitlement'
import { refuseOwnTaskMoveWhileAsking } from './ownTaskWhileAsking'

interface ChangeTasksArgs {
  taskIds: string[]
  state?: TaskState
  sprintId?: string | null
  /** A task's key or id, or null for none. */
  parent?: string | null
  assignedAgentId?: string | null
  archived?: boolean
}

type NotChanged = { task: string; reason: string }

const NOTHING_ASKED = 'Name what to change: a state, a sprint, a parent, an agent, or archived. Nothing was changed.'

export async function changeTasksOp(ctx: CallerContext, args: ChangeTasksArgs) {
  const asked = [args.state, args.sprintId, args.parent, args.assignedAgentId, args.archived].some(v => v !== undefined)
  if (!asked) throw new ControlPlaneError('invalid', NOTHING_ASKED)
  if (!Array.isArray(args.taskIds) || args.taskIds.length === 0) throw new ControlPlaneError('invalid', 'Name the tasks to change. Nothing was changed.')
  if (args.taskIds.length > CHANGE_TASKS_MAX) throw new ControlPlaneError('invalid', `At most ${CHANGE_TASKS_MAX} tasks at once. Nothing was changed.`)

  const notChanged: NotChanged[] = []
  const ids: string[] = []
  const reader = await keyReaderOf(ctx)
  for (const words of args.taskIds) {
    const found = await taskIdFor(words, reader)
    if ('refusal' in found) notChanged.push({ task: words, reason: found.refusal })
    else if (!ids.includes(found.taskId)) ids.push(found.taskId)
  }
  const tasks = await prisma.task.findMany({
    where: { id: { in: ids } },
    select: { id: true, projectId: true, runState: true, number: true, project: { select: { key: true } } },
  })
  const projects = new Set(tasks.map(t => t.projectId))
  if (projects.size > 1) throw new ControlPlaneError('invalid', 'The tasks are in more than one project: change one project\'s at a time. Nothing was changed.')
  if (tasks.length === 0) throw new ControlPlaneError('not_found', `None of those tasks was found: ${notChanged.map(n => n.reason).join('; ')}`)
  const projectId = tasks[0]!.projectId
  const { seesWork } = await requireProjectEntitlement(ctx, projectId, 'change_tasks', 'plan')
  // Before any of them is written: one field, or one task, that isn't theirs to change stops them all.
  await asControlPlane(async () => refuseWorkFields(args, seesWork))
  await asControlPlane(() => refuseChangingRuns(tasks.map(t => t.id), { state: args.state, archived: args.archived }, seesWork))
  refuseOwnTaskMoveWhileAsking(ctx, tasks.map(t => t.id), args.state !== undefined)
  if (args.assignedAgentId) await asControlPlane(() => requireAgentOnProject(projectId, args.assignedAgentId!))
  const parentId = await parentIdOf(args.parent, ctx, { taskIds: tasks.map(t => t.id) })
  const actor = callerActor(ctx)
  const by = await editorOfCall(ctx, seesWork)

  // All of them into the sprint, or none: planning refuses the whole set when one task cannot go (an epic, say).
  if (args.sprintId !== undefined) await applySprint(projectId, tasks.map(t => t.id), args.sprintId, actor)

  const changed: string[] = []
  for (const task of tasks) {
    const key = `${task.project.key}-${task.number}`
    const done: string[] = args.sprintId !== undefined ? ['its sprint'] : []
    try {
      if (args.state) { await applyPlace(task.id, { state: args.state }, actor); done.push('its state') }
      if (parentId !== undefined) { await asControlPlane(() => setTaskPlan(task.id, { parentId }, actor, false, by?.userId)); done.push('its parent') }
      if (args.assignedAgentId !== undefined) { await updateTask({ taskId: task.id, assignedAgentId: args.assignedAgentId, actor, by }); done.push('its agent') }
      if (args.archived !== undefined) await applyArchived(task, args.archived, actor)
      changed.push(key)
    } catch (err) {
      if (!(err instanceof ControlPlaneError)) throw err
      notChanged.push({ task: key, reason: (refusalAfter(err, done) as ControlPlaneError).message })
    }
  }
  return { success: notChanged.length === 0, changed, notChanged }
}
