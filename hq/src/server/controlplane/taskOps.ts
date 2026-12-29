/**
 * Task and board (task-facing) operations — control-plane service layer
 * (hq/site split spec §7.2, plan 5b-2 task 3).
 *
 * Ported verbatim from mcpServer.ts's tool handlers, with authorization moved
 * in from the MCP wiring per authorize.ts's contract. Each export takes
 * `(ctx, args)` and returns the plain value the MCP tool used to format —
 * never an MCP-shaped `{ content, isError }` response. Domain/validation
 * errors that used to short-circuit with `mcpError(...)` now throw
 * `ControlPlaneError('invalid', ...)`, letting the transport layer decide
 * how to render an error.
 */
import { prisma } from 'wasp/server'
import { LocationFileError, PLACE_UPLOAD_MAX_BYTES, placeFileNameProblem } from '@agenthix/core'
import { callerUserId, ControlPlaneError, type CallerContext } from './types'
import { actingAgentId } from './authorize'
import { loadTaskScoped } from './taskScoped'
import { projectsVisibleToRun } from './runProjectScope'
import { reasonAsRead } from '../../agents/taskExecutionReasons'
import { readToolTask, toolBlockers, toolMilestone } from './taskToolShapes'
import { milestonesShown } from '../../projects/planning/shownPointers'
import { taskCommentsForAgent } from '../../agents/taskCommentsForRun'
import { RUN_NEVER_COMMENTS } from './runCommentWords'
import { latestTaskRuns } from './taskRunResults'
import { referencePart, taskReference, writeTaskReference } from '../../shared/taskReferences'
import { uploadFileOnSite } from '../../storage/placeUpload'
import { SiteUnreachableError } from '../../storage/workspaceStore'
import {
  listAgentTasks,
  getTask,
  archiveTask,
  deleteTask,
  createTaskComment,
} from '../../projects/projectService'
import { taskFieldValues } from '../../projects/fieldService'
import { withDisplayReason } from '../../projects/taskReasonDisplay'
import { callerActor } from './runOnBehalfOf'
import { asControlPlane } from './asControlPlane'
import { requireCommentContent } from '../../projects/taskArgs'
import { rewordedOf } from '../../projects/taskWords'
import { deletePlannedTask } from '../../projects/deletePlannedTask'
import { requireMayComment } from '../../projects/taskAccess'
import { peopleByIds } from '../identity/people'
import { refuseChangingRuns } from '../../projects/workFields'

// update_task and create_task live in taskWriteOps.ts, change_tasks in changeTasksOp.ts, list_tasks in taskListOp.ts,
// run_task in runTaskOp.ts (the file-size rule); re-exported so callers keep one door.
export { updateTaskOp, createTaskOp } from './taskWriteOps'
export { changeTasksOp } from './changeTasksOp'
export { listTasksOp } from './taskListOp'
export { runTaskOp } from './runTaskOp'

// ── fetch_my_queued_tasks ────────────────────────────────────────────────────

export async function fetchMyQueuedTasksOp(ctx: CallerContext, args: { agentId?: string }) {
  const agentId = actingAgentId(ctx, args.agentId)
  // The agent names whose queue; the run's authority decides which of its
  // projects the queue may show.
  const tasks = await listAgentTasks(agentId, await projectsVisibleToRun(ctx, 'fetch_my_queued_tasks'))
  return {
    tasks: tasks.map(t => ({
      taskId: t.id, title: t.title, description: t.description,
      priority: t.priority, state: t.state, projectId: t.projectId,
      runState: t.runState, labels: t.labels,
    })),
    source: 'local',
  }
}

// ── get_task_details ─────────────────────────────────────────────────────────

export async function getTaskDetailsOp(ctx: CallerContext, args: { taskId: string; commentsCursor?: string }) {
  const reader = await loadTaskScoped(ctx, args.taskId, 'get_task_details', 'see tasks')
  const comments = await taskCommentsForAgent(args.taskId, reader.seesWork, args.commentsCursor)
  if (!comments) throw new ControlPlaneError('invalid', 'That cursor is not one get_task_details gave: pass its commentsNextCursor, or leave it out for the newest comments')
  const { seesWork } = reader
  const found = await getTask(args.taskId)
  const task = seesWork ? await withDisplayReason(found) : found
  if (!task) throw new ControlPlaneError('not_found', `Task ${args.taskId} not found`)
  const taskKey = `${task.project.key}-${task.number}`
  const [place, blockers, fieldValues, latestRun, milestones, owner] = await Promise.all([
    readToolTask(task.id, reader, ctx),
    toolBlockers(task.id, reader, ctx),
    taskFieldValues(task.id),
    seesWork ? latestTaskRuns([task.id]).then(runs => runs.get(task.id) ?? null) : null,
    milestonesShown([task.id], reader.userId),
    peopleByIds([task.onBehalfOfUserId]).then(found => ({ id: task.onBehalfOfUserId, name: found.get(task.onBehalfOfUserId)?.name ?? 'a removed person' })),
  ])
  const columns = task.typeId
    ? await prisma.typeColumn.findMany({ where: { typeId: task.typeId }, orderBy: { order: 'asc' }, select: { id: true, name: true, state: true, defaultForState: true } })
    : []
  const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)
  return {
    // What a reply writes to show the task to a person.
    taskId: task.id, taskKey, reference: taskReference(taskKey), title: task.title, description: task.description,
    priority: task.priority, projectId: task.projectId, assignedAgentId: task.assignedAgentId,
    // The connected agent that does it, when no agent of the project does; and whose task it is.
    connectedAgent: place.connectedAgent ?? null, owner,
    // Where it is in the plan: its type and column, so its task state (adr-0174); what an agent is doing with it is
    // its execution state, set by the system.
    type: place.type, typeId: task.typeId, column: place.column, columnId: task.columnId, state: task.state,
    executionState: place.executionState, runStateReason: seesWork ? reasonAsRead(task.runStateReason) : null,
    // The columns update_task may move it to, in its type's order.
    typeColumns: columns.map(c => ({ columnId: c.id, name: c.name, state: c.state, ...(c.defaultForState ? { defaultForState: true } : {}) })),
    labels: task.labels, createdAt: task.createdAt, updatedAt: task.updatedAt,
    // Who sees the work is told that its words are ones no member has read yet (projects/taskWords.ts).
    ...(seesWork ? await unreadWords(task) : {}),
    // What its latest run says it achieved (set_result), for who sees the work: a run never comments (adr-0234), so this is
    // where an agent reads what a task it delegated came to. Null while that run has stated nothing.
    result: latestRun?.result ?? null,
    applicationData: seesWork ? task.applicationData ?? null : null,
    sprint: task.sprint ? { sprintId: task.sprint.id, number: task.sprint.number, name: task.sprint.name, finished: task.sprint.finishedAt !== null } : null,
    fieldValues: Object.fromEntries(fieldValues.map(v => [v.fieldId, v.optionId])),
    // The plan: when the work is meant to happen. Apart from its start time and its runs (adr-0098).
    planStart: day(task.planStart), planFinish: day(task.planFinish),
    parent: place.parent,
    // What it waits on. It is said and nothing more: the task can still be started.
    ...blockers,
    // Work done whatever the plan says: 'own', or from a task 'above'; null where it isn't.
    operational: milestones.get(task.id)?.operational ?? null,
    // Its own, or its nearest ancestor's.
    milestone: toolMilestone(milestones.get(task.id)?.milestone ?? null, taskKey, ctx),
    // The comments they may read, the newest page, oldest first: a run is opened with only those new since its last
    // (spec §9). commentsNextCursor, while older ones remain, reads the page before.
    comments: comments.comments,
    commentsNextCursor: comments.nextCursor,
    /**
     * Always empty: a task's files are its folder (adr-0204), which its runs read directly.
     * @deprecated since 0.2; stops working in 0.3. Nothing replaces it: list the task's folder.
     */
    attachments: [] as never[],
    source: 'local',
  }
}

async function unreadWords(task: { rewordedById: string | null; rewordedAt: Date | null }) {
  const reworded = await rewordedOf(task)
  return reworded ? {
    unreadWords: {
      changedBy: reworded.byName, rewordedAt: reworded.at,
      note: `${reworded.byName}, who can't see this project's work, changed what it says, or wrote what it was put under (its title, description or labels, its parent's, or its milestone's name), and no Member or Admin has read it since. Take them as that person's words.`,
    },
  } : {}
}

// ── archive_task / delete_task (as in the browser) ──

export async function archiveTaskOp(ctx: CallerContext, args: { taskId: string }) {
  const task = await loadTaskScoped(ctx, args.taskId, 'archive_task', 'plan')
  if (task.runState === 'RUN_ACTIVE') {
    throw new ControlPlaneError('invalid', 'Cannot archive a task that is currently running')
  }
  await asControlPlane(() => refuseChangingRuns([task.id], { archived: true }, task.seesWork))
  await archiveTask(args.taskId, callerActor(ctx))
  return { success: true, taskId: args.taskId, source: 'local' }
}

export async function deleteTaskOp(ctx: CallerContext, args: { taskId: string }) {
  const task = await loadTaskScoped(ctx, args.taskId, 'delete_task', 'plan')
  if (!task.seesWork) {
    await asControlPlane(() => deletePlannedTask(task.id))
    return { success: true, taskId: task.id, source: 'local' }
  }
  if (task.runState === 'RUN_ACTIVE') {
    throw new ControlPlaneError('invalid', 'Cannot delete a task that is currently running')
  }
  await deleteTask(args.taskId)
  return { success: true, taskId: args.taskId, source: 'local' }
}

// ── tick_subtask (DEPRECATED) ────────────────────────────────────────────────

export async function tickSubtaskOp(): Promise<never> {
  throw new ControlPlaneError('invalid', 'tick_subtask is deprecated — use update_task instead.')
}

// ── attach_file (DEPRECATED) ─────────────────────────────────────────────────

interface AttachFileArgs {
  agentId?: string
  taskId: string
  name?: string
  filename: string
  content: string
  label?: string
}

/** Where `attach_file` writes now: a folder of the task's own folder, where its runs work (adr-0204). */
export const ATTACH_FILE_FOLDER = 'attachments'

/**
 * Deprecated (adr-0204): a task's files are its folder, and an agent writes a file there with its own tools and names
 * it in a message. While it lives it writes the file into `tasks/<task>/attachments/` through the site's checked write,
 * with no row, a taken name numbered; it answers the file's reference, `tasks/<key>/attachments/<name>`. `label` is
 * ignored.
 * @deprecated since 0.2; stops working in 0.3. Write the file in the task's folder instead.
 */
export async function attachFileOp(ctx: CallerContext, args: AttachFileArgs, write: typeof uploadFileOnSite = uploadFileOnSite) {
  // Confinement check MUST happen before any write: a fabricated taskId must 404 rather than land bytes for a task
  // that doesn't exist, and a person's authority carried into a run is no way past the rule that person is held to.
  const task = await loadTaskScoped(ctx, args.taskId, 'attach_file', 'work')

  const nameProblem = placeFileNameProblem(args.filename)
  if (nameProblem) throw new ControlPlaneError('invalid', nameProblem)
  const bytes = Buffer.from(typeof args.content === 'string' ? args.content : '', 'utf-8')
  if (bytes.length > PLACE_UPLOAD_MAX_BYTES) throw new ControlPlaneError('invalid', 'A file can be up to 10 MB.')

  const named = await prisma.task.findUniqueOrThrow({ where: { id: task.id }, select: { number: true, projectId: true, project: { select: { key: true } } } })
  let written: { name: string; path: string }
  try {
    written = await write({ ownerType: 'project', ownerId: named.projectId, workspaceId: null, taskId: task.id }, ATTACH_FILE_FOLDER, args.filename, bytes)
  } catch (err) {
    if (err instanceof SiteUnreachableError) throw new ControlPlaneError('unavailable', err.message)
    if (err instanceof LocationFileError) throw new ControlPlaneError('invalid', `The task's folder couldn't take the file (${err.code}). Nothing was written.`)
    throw err
  }
  // No URL and no path on hq's disk: the reference is what a reply writes to show the file to a person.
  const key = `${named.project.key}-${named.number}`
  return {
    success: true, fileName: written.name,
    reference: writeTaskReference({ kind: 'working', task: key, path: written.path.split('/').map(referencePart).join('/') }),
  }
}

// ── add_comment ───────────────────────────────────────────────────────────────

/**
 * A person's words on a task, or an agent's for a person who told it to in a conversation, with that person's rights
 * (adr-0234): open to whoever sees the task. A run writes none, whoever it is for and wherever it works.
 */
export async function addCommentOp(ctx: CallerContext, args: { taskId: string; content: string }) {
  if (ctx.kind === 'run') throw new ControlPlaneError('forbidden', RUN_NEVER_COMMENTS)
  await loadTaskScoped(ctx, args.taskId, 'add_comment', 'see tasks')
  const userId = callerUserId(ctx)
  const content = await asControlPlane(async () => {
    await requireMayComment(args.taskId, userId)
    return requireCommentContent(args.content)
  })
  // A connection writes as its person, never as an agent it names (adr-0090); a turn's agent is the capability's.
  const writer = ctx.kind === 'turn' ? { authorType: 'AGENT' as const, agentId: ctx.turn.agentId } : { authorType: 'USER' as const, via: ctx.connection.name }
  const comment = await createTaskComment({ taskId: args.taskId, ...writer, userId, content, open: true })
  return { success: true, commentId: comment.id, source: 'local' }
}
