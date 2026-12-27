/**
 * create_task and update_task — control-plane service layer, split from taskOps.ts (see its header for the shared
 * conventions).
 *
 * A task has a type and is in one of its type's columns, so in a task state (adr-0174). A new one starts in Backlog,
 * last in the project's order, unless a column or a state is named. Each change goes through the service the screens
 * use, as the person the call is for, and none starts, stops or queues a run (adr-0175): creating, moving or assigning
 * a task starts nothing. The one explicit act here is create_task asked to start (`queue`), through the start gate
 * (startGate.ts), as run_task is.
 */
import { prisma, HttpError } from 'wasp/server'
import type { TaskState } from '@prisma/client'
import { ControlPlaneError, type CallerContext } from './types'
import { requireProjectEntitlement } from './authorize'
import { originOfRun, callerActor, callerQueuer, personOfRun } from './runOnBehalfOf'
import { checkedTaskModel } from '../../models-settings/taskModelChoice'
import { loadTaskScoped } from './taskScoped'
import { asControlPlane } from './asControlPlane'
import { createTask, updateTask } from '../../projects/projectService'
import { refuseChangingRuns, refuseWorkFields } from '../../projects/workFields'
import { setTaskPlan, hasPlanChange, type PlanChange } from '../../projects/taskPlanService'
import { assignByTool, holderAsked } from '../../projects/holder/toolHolder'
import type { Holder } from '../../projects/holder/holder'
import { checkedTaskWorkspace } from '../../branches/taskWorkspace'
import { applyBlockers, blockerIdsOf, optionalTaskIdOf, opensTasks, parentIdOf, readToolTask } from './taskToolShapes'
import { checkedMilestone, checkedOperational } from '../../projects/planning/milestones'
import { applyArchived, applyFieldValues, applyPlace, applySprint, hasPlace, refusalAfter, refuseBeforeMaking } from './taskToolWrites'
import { startGate } from './startGate'
import { startByTool } from './startByTool'
import { refuseOwnTaskMoveWhileAsking } from './ownTaskWhileAsking'
import type { TaskEditor } from '../../projects/taskWords'
import { staysHere } from './runPerson'
import { setTaskProducts } from '../../products/taskProducts'

type Priority = 'low' | 'medium' | 'high'

/** What create_task and update_task share (core's TASK_FIELDS). */
interface TaskFieldArgs {
  title?: string
  description?: string
  typeId?: string
  columnId?: string
  state?: TaskState
  sprintId?: string | null
  /** The parent's key or id, or null for none. */
  parent?: string | null
  /** All the tasks it waits on, by key or id. */
  blockedBy?: string[]
  assignedAgentId?: string | null
  priority?: Priority
  labels?: string[]
  planStart?: string | null
  planFinish?: string | null
  milestoneId?: string | null
  operational?: boolean
  /** All the products it is for, by id; [] for none. */
  productIds?: string[]
  workspaceId?: string | null
  fieldValues?: Record<string, string>
}

const planOf = (a: Omit<TaskFieldArgs, 'milestoneId'> & Pick<PlanChange, 'parentId' | 'milestoneId'>): PlanChange =>
  ({ planStart: a.planStart, planFinish: a.planFinish, parentId: a.parentId, milestoneId: a.milestoneId, operational: a.operational })

// ── update_task ───────────────────────────────────────────────────────────────

interface UpdateTaskArgs extends TaskFieldArgs {
  taskId: string
  afterTaskId?: string
  beforeTaskId?: string
  archived?: boolean
  /** The task's Model field: a picker value, or null to follow its agent's default. */
  modelChoice?: string | null
  /** The change to its words that get_task_details gave, which the person has read. */
  rewordedAt?: string
}

/** The person a call is for, whose lists the model is checked against: a person's own call, else its run's person. */
async function personOfCall(ctx: CallerContext): Promise<string | null> {
  if (ctx.kind === 'connection') return ctx.connection.userId
  if (ctx.kind === 'turn') return ctx.turn.actingUserId ?? null
  return personOfRun(ctx.claims)
}

async function checkedModelChoice(ctx: CallerContext, task: { id: string; projectId: string }, args: UpdateTaskArgs, to: Holder | undefined): Promise<string | null> {
  const userId = await personOfCall(ctx)
  if (!userId) throw new ControlPlaneError('forbidden', 'The model is chosen for a person, and this call is for no one. Nothing was changed.')
  const agentId = to !== undefined ? (to?.kind === 'agent' ? to.agentId : null)
    : (await prisma.task.findUnique({ where: { id: task.id }, select: { assignedAgentId: true } }))?.assignedAgentId ?? null
  try {
    return await checkedTaskModel(args.modelChoice, { projectId: task.projectId, agentId, userId })
  } catch (err) {
    throw new ControlPlaneError('invalid', `${err instanceof Error ? err.message : 'That model cannot be used here'}. Nothing was changed.`)
  }
}

/** Who a call's edit is by or for: the person, or the agent working for them, who has read nothing for them. */
export async function editorOfCall(ctx: CallerContext, seesWork: boolean, rewordedAt?: string): Promise<TaskEditor | undefined> {
  const userId = await personOfCall(ctx)
  return userId ? { userId, seesWork, inPerson: ctx.kind === 'connection', ...(rewordedAt ? { rewordedAt } : {}) } : undefined
}

export async function updateTaskOp(ctx: CallerContext, args: UpdateTaskArgs) {
  const task = await loadTaskScoped(ctx, args.taskId, 'update_task', 'plan')
  // Before anything is written: a call that mixes the plan and the work changes nothing (access.md A4, AS6).
  await asControlPlane(async () => refuseWorkFields(args, task.seesWork))
  refuseOwnTaskMoveWhileAsking(ctx, [task.id], [args.typeId, args.columnId, args.state].some(v => v !== undefined))
  const actor = callerActor(ctx)
  const parentId = await parentIdOf(args.parent, ctx, { taskIds: [task.id] })
  const blockedBy = await blockerIdsOf(args.blockedBy, ctx)
  const place = {
    typeId: args.typeId, columnId: args.columnId, state: args.state,
    afterTaskId: (await optionalTaskIdOf(args.afterTaskId, ctx)) ?? undefined,
    beforeTaskId: (await optionalTaskIdOf(args.beforeTaskId, ctx)) ?? undefined,
  }
  const milestoneId = await asControlPlane(() => checkedMilestone(args.milestoneId, opensTasks(ctx), task.id))
  // Before anything is written, as everything else a call can be refused for.
  await asControlPlane(async () => checkedOperational(args.operational, milestoneId))
  const plan = planOf({ ...args, parentId, milestoneId })
  const content = Object.fromEntries(Object.entries({
    title: args.title, description: args.description, labels: args.labels, priority: args.priority,
  }).filter(([, v]) => v !== undefined))
  const fields = args.fieldValues && Object.keys(args.fieldValues).length > 0 ? args.fieldValues : null
  const asked = hasPlace(place) || hasPlanChange(plan) || Object.keys(content).length > 0 || args.workspaceId !== undefined ||
    args.sprintId !== undefined || blockedBy !== undefined || fields !== null || args.archived !== undefined || args.modelChoice !== undefined ||
    args.productIds !== undefined || args.assignedAgentId !== undefined
  if (!asked) throw new ControlPlaneError('invalid', 'Name at least one thing to change. Nothing was changed.')

  const to = await holderAsked(ctx, task.projectId, args)
  const workspaceId = await asControlPlane(() => checkedTaskWorkspace(task.projectId, args.workspaceId))
  const modelChoice = args.modelChoice === undefined ? undefined : await checkedModelChoice(ctx, task, args, to)

  await asControlPlane(() => refuseChangingRuns([task.id], { columnId: args.columnId, state: args.state, archived: args.archived }, task.seesWork))

  // The changes most often refused go first, so a refusal usually leaves the task as it was.
  const done: string[] = []
  try {
    if (to !== undefined) { await assignByTool(ctx, task.id, to, await editorOfCall(ctx, task.seesWork)); done.push('its agent') }
    if (hasPlace(place)) { await applyPlace(task.id, place, actor); done.push('its place') }
    if (hasPlanChange(plan)) {
      const mover = (await editorOfCall(ctx, task.seesWork))?.userId
      await asControlPlane(() => setTaskPlan(task.id, plan, actor, staysHere(ctx), mover)); done.push('its plan or parent')
    }
    if (blockedBy) { await applyBlockers(task.id, blockedBy, task, ctx); done.push('what it waits on') }
    if (args.productIds !== undefined) { await asControlPlane(() => setTaskProducts(task.id, args.productIds, actor)); done.push('its products') }
    if (args.sprintId !== undefined) { await applySprint(task.projectId, [task.id], args.sprintId, actor); done.push('its sprint') }
    if (fields) { await applyFieldValues(task.id, fields, actor); done.push('its field values') }
    if (Object.keys(content).length > 0 || workspaceId !== undefined) {
      await updateTask({ taskId: task.id, ...content, ...(workspaceId !== undefined ? { workspaceId } : {}), actor, by: await editorOfCall(ctx, task.seesWork, args.rewordedAt) })
      done.push('its details')
    }
    if (modelChoice !== undefined) { await prisma.task.update({ where: { id: task.id }, data: { modelChoice } }); done.push('its model') }
    if (args.archived !== undefined) await applyArchived(task, args.archived, actor)
  } catch (err) {
    throw refusalAfter(err, done)
  }
  return { success: true, taskId: task.id, task: await readToolTask(task.id, task, ctx) }
}

// ── create_task ───────────────────────────────────────────────────────────────

interface CreateTaskArgs extends TaskFieldArgs {
  title: string
  projectId: string
  /** Start a run of it once created: only through the start gate (startGate.ts); refused, it is created, not started. */
  queue?: boolean
}

export async function createTaskOp(ctx: CallerContext, args: CreateTaskArgs) {
  const planner = await requireProjectEntitlement(ctx, args.projectId, 'create_task', 'plan')
  await asControlPlane(async () => refuseWorkFields(args, planner.seesWork, { making: true }))
  const holder = await holderAsked(ctx, args.projectId, args)
  const workspaceId = await asControlPlane(() => checkedTaskWorkspace(args.projectId, args.workspaceId))
  const parentId = await parentIdOf(args.parent, ctx, { projectId: args.projectId })
  const blockedBy = await blockerIdsOf(args.blockedBy, ctx)
  const milestoneId = await asControlPlane(() => checkedMilestone(args.milestoneId, opensTasks(ctx)))
  await asControlPlane(async () => checkedOperational(args.operational, milestoneId))
  // Asked before the task is made, so a refusal makes none (nor its line on a board, nor its number).
  await asControlPlane(() => refuseBeforeMaking(args.projectId, { ...args, blockedBy }))
  const origin = await originOfRun(ctx, args.projectId, 'create_task', 'plan')
  const actor = callerActor(ctx)
  const by = await editorOfCall(ctx, planner.seesWork)
  // Who may start it, and at what depth: refused, the task is still created, but not started, and the result says so.
  const gate = args.queue === true ? await startGate(ctx) : null
  const task = await asControlPlane(() => createTask({
    title: args.title, projectId: args.projectId,
    typeId: args.typeId, columnId: args.columnId, state: args.state,
    holder, description: args.description, labels: args.labels,
    priority: args.priority, milestoneId, operational: args.operational, ...(workspaceId ? { workspaceId } : {}), productIds: args.productIds,
    origin, by, parentId,
  }))
  // What changed in the moment since it was asked, and so breaks a rule now, leaves no task behind: the call is refused whole.
  try {
    const plan = planOf({ ...args, parentId: undefined, milestoneId: undefined, operational: undefined })
    if (hasPlanChange(plan)) await asControlPlane(() => setTaskPlan(task.id, plan))
    if (blockedBy?.length) await applyBlockers(task.id, blockedBy, planner, ctx)
    if (args.sprintId) await applySprint(args.projectId, [task.id], args.sprintId, actor)
    if (args.fieldValues) await applyFieldValues(task.id, args.fieldValues, actor)
  } catch (err) {
    // Nor a line in its milestone's Activity of a task that never was.
    await prisma.milestoneActivity.deleteMany({ where: { taskId: task.id } })
    await prisma.task.delete({ where: { id: task.id } })
    if (err instanceof HttpError && err.statusCode < 500) throw new ControlPlaneError('invalid', err.message)
    throw err
  }
  const started = !gate ? {} : gate.refusal !== null ? { queued: false, note: gate.refusal } : await startCreated(task.id, args.projectId, gate, callerQueuer(ctx))
  return { success: true, taskId: task.id, task: await readToolTask(task.id, planner, ctx), ...started }
}

/** A task create_task was asked to start: started now, or next in its agent's line, or why not. */
async function startCreated(
  taskId: string,
  projectId: string,
  gate: Parameters<typeof startByTool>[2],
  queuer: Parameters<typeof startByTool>[3],
): Promise<{ queued: boolean; note?: string }> {
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { assignedAgent: true, assignedUserId: true } })
  if (task?.assignedUserId) return { queued: false, note: 'The task was not started: a connected agent has it, so nothing here runs it.' }
  if (!task?.assignedAgent) return { queued: false, note: 'The task was not started: it has no agent to do it. Assign one with update_task, then start it with run_task.' }
  const result = await startByTool({ id: taskId, projectId }, task.assignedAgent, gate, queuer)
  if (!result || result.outcome === 'skipped') return { queued: false, note: 'The task was not started: something else changed it first.' }
  if (result.outcome === 'failed') return { queued: true, note: `It did not start: ${result.reason}` }
  return { queued: true }
}
