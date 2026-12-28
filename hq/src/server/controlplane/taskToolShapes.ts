/**
 * What the task, board and sprint tools answer about a task, and how they read a task named by its key or its id.
 * A task is answered as the board cards draw it (boardCardService.ts): its key, type, column, task state, execution
 * state and agent, never its rank, which is only its place in the project's order.
 */
import { HttpError, prisma } from 'wasp/server'
import { isReportQuiet, type AgentReport, type BoardFilter, type TaskMilestonePointer, type TaskPointer } from '@agenthix/core'
import { boardCard, CARD_SELECT, type BoardCard, type CardRow } from '../../projects/boardCardService'
import { checkedParent, seenParent, type CheckedParentId } from '../../projects/planning/parent'
import { changeBlockers, checkedBlocker, readBlockers, type Blocker, type CheckedBlockerId } from '../../projects/planning/blockers'
import { parentsOf, taskPointers } from '../../projects/planning/pointers'
import type { TasksReader } from '../../projects/taskAccess'
import { ControlPlaneError, type CallerContext } from './types'
import { reachesOwnSpace } from './runPerson'
import { asControlPlane } from './asControlPlane'
import { requireProjectEntitlement } from './authorize'
import { callerActor } from './runOnBehalfOf'
import { keyReaderOf, noTask, taskIdFor } from './taskKey'
import { productIdsOfTasks } from '../../products/projectProducts'

export type ToolTask = {
  taskId: string
  key: string
  title: string
  type: string | null
  column: string | null
  columnId: string | null
  state: string
  /** Null to someone who doesn't see the project's work. */
  executionState: string | null
  priority: string
  agent: { id: string; name: string } | null
  /** The connected agent that does it, when no agent of the project does: the connection's name, and whose it is. */
  connectedAgent?: { name: string; for: { id: string; name: string }; reported?: { state: string; at: string; where: string | null; quiet?: true } }
  sprintId: string | null
  parent: ToolParent | null
  /** The products it is for, by id; left out when it names none. */
  productIds?: string[]
}

/**
 * A task's parent, as a tool answers it: its title and due date, and its key where the caller reaches it. A run in a
 * project sees only its project (adr-0060), so it is told of a parent elsewhere and nothing more.
 */
export type ToolParent = { key?: string; title: string; due: string | null } | { inAnotherProject: true }

const projectOf = (key: string) => key.slice(0, key.lastIndexOf('-'))

/**
 * `parent` as its person is shown it (planning/pointers.ts), then narrowed to what the caller reaches. A conversation's
 * reply is read by others, and a connection may be limited to some projects: either is given no key of another project.
 */
export function toolParent(parent: TaskPointer | null, taskKey: string, ctx: CallerContext): ToolParent | null {
  if (!parent) return null
  const shown = { title: parent.name, due: parent.date ? parent.date.toISOString().slice(0, 10) : null }
  if (parent.key && projectOf(parent.key) === projectOf(taskKey)) return { key: parent.key, ...shown }
  if (ctx.kind === 'run' && !reachesOwnSpace(ctx)) return { inAnotherProject: true }
  const reaches = ctx.kind === 'run' || (ctx.kind === 'connection' && ctx.connection.projectIds === null)
  return parent.key && reaches ? { key: parent.key, ...shown } : shown
}

/**
 * A milestone, as a tool answers it, under the parent's rule but for a run in a project: it is told of one in its own
 * project alone (access.md A12).
 */
export type ToolMilestone = { milestoneId?: string; key?: string; name: string; date: string | null; released: boolean }

export function toolMilestone(milestone: TaskMilestonePointer | null, taskKey: string, ctx: CallerContext): ToolMilestone | null {
  const shown = toolParent(milestone, taskKey, ctx)
  if (!milestone || !shown || 'inAnotherProject' in shown) return null
  return { ...(shown.key ? { milestoneId: milestone.id, key: shown.key } : {}), name: shown.title, date: shown.due, released: milestone.released }
}

/** Rows as their reader is answered them: to one who doesn't see the project's work, nothing of what its agent is doing. */
export async function toolTasks(rows: CardRow[], reader: TasksReader, ctx: CallerContext): Promise<ToolTask[]> {
  const [parents, products] = await Promise.all([parentsOf(rows, reader.userId), productIdsOfTasks(rows.map(r => r.id))])
  return rows.map((t) => {
    const productIds = products.get(t.id)
    return { ...toolTaskOfCard(boardCard(t, reader.seesWork, parents), ctx), ...(productIds ? { productIds } : {}) }
  })
}

/** `quiet`: it said it was running, and has said nothing for ten minutes. */
const reportedForTool = (r: AgentReport | undefined) =>
  (r ? { reported: { state: r.state.toLowerCase(), at: r.at, where: r.where, ...(isReportQuiet(r, new Date()) ? { quiet: true as const } : {}) } } : {})

/** A board's card, as the tools answer it. */
export function toolTaskOfCard(c: BoardCard, ctx: CallerContext): ToolTask {
  return {
    taskId: c.id, key: c.key, title: c.title, type: c.type?.name ?? null, column: c.column?.name ?? null,
    columnId: c.column?.id ?? null, state: c.state, executionState: c.executionState, priority: c.priority,
    agent: c.agent ? { id: c.agent.id, name: c.agent.name } : null,
    ...(c.connectedAgent ? { connectedAgent: { name: c.connectedAgent.via, for: { id: c.connectedAgent.userId, name: c.connectedAgent.name }, ...reportedForTool(c.connectedAgent.report) } } : {}), sprintId: c.sprintId,
    parent: toolParent(c.parent, c.key, ctx),
  }
}

export async function readToolTask(taskId: string, reader: TasksReader, ctx: CallerContext): Promise<ToolTask> {
  const row = await prisma.task.findUnique({ where: { id: taskId }, select: CARD_SELECT })
  if (!row) throw new ControlPlaneError('not_found', `Task ${taskId} not found`)
  return (await toolTasks([row], reader, ctx))[0]!
}

/** The id of a task named by its key or id, read for the call's acting person, or the refusal saying it names none. */
export async function taskIdOf(words: string, ctx: CallerContext): Promise<string> {
  const found = await taskIdFor(words, await keyReaderOf(ctx))
  if ('refusal' in found) throw new ControlPlaneError('not_found', found.refusal)
  return found.taskId
}

/**
 * The parent a tool names, checked to be one the caller reaches: a run in a project, or a connection limited to some,
 * puts nothing under a task elsewhere. One they can't open is refused as a key that names no task.
 */
export async function parentIdOf(words: string | null | undefined, ctx: CallerContext, what: { taskIds: readonly string[] } | { projectId: string }): Promise<CheckedParentId | null | undefined> {
  if (words === undefined || words === null) return words
  return (await reached(words, ctx, (id, opens) => checkedParent(id, opens, what)))!
}

/** A parent a tool looks under, checked to be one the caller reaches: nothing is put there. */
export async function filterParentOf(words: string | null | undefined, ctx: CallerContext): Promise<string | undefined> {
  return words === undefined || words === null ? undefined : (await reached(words, ctx, seenParent)).id
}

/** The tasks a tool says one waits on, each checked as a parent is. */
export async function blockerIdsOf(words: readonly string[] | undefined, ctx: CallerContext): Promise<CheckedBlockerId[] | undefined> {
  if (words === undefined) return undefined
  const ids: CheckedBlockerId[] = []
  for (const w of words) ids.push(await reached(w, ctx, checkedBlocker))
  return [...new Set(ids)]
}

async function reached<Id>(words: string, ctx: CallerContext, check: (id: string, opens: (projectId: string) => Promise<boolean>) => Promise<Id>): Promise<Id> {
  const id = await taskIdOf(words, ctx)
  try {
    return await check(id, opensTasks(ctx))
  } catch (err) {
    if (err instanceof HttpError && err.statusCode === 404) throw new ControlPlaneError('not_found', noTask(words.trim()).refusal)
    // Any other refusal, such as a closed project's, in its own words.
    return asControlPlane(() => Promise.reject(err))
  }
}

export type ToolBlockers = { blockedBy: { key: string; title: string; state: string }[]; blockedByElsewhere?: number }

/** What a task waits on that the caller reaches, and how many more there are, of which it is told nothing (access.md A12, A14). */
async function reachedBlockers(taskId: string, reader: TasksReader, ctx: CallerContext): Promise<{ near: Blocker[]; elsewhere: number }> {
  const { blockers, unseen } = await readBlockers(taskId, reader.userId)
  const opens = opensTasks(ctx)
  const open = new Map<string, boolean>()
  for (const id of new Set(blockers.map(b => b.project.id))) open.set(id, await opens(id))
  const near = blockers.filter(b => open.get(b.project.id))
  return { near, elsewhere: unseen + blockers.length - near.length }
}

export async function toolBlockers(taskId: string, reader: TasksReader, ctx: CallerContext): Promise<ToolBlockers> {
  const { near, elsewhere } = await reachedBlockers(taskId, reader, ctx)
  return { blockedBy: near.map(b => ({ key: b.key, title: b.title, state: b.state })), ...(elsewhere > 0 ? { blockedByElsewhere: elsewhere } : {}) }
}

/** Makes these all a task waits on, of those the caller reaches: one it was not told of stays. */
export async function applyBlockers(taskId: string, ids: readonly CheckedBlockerId[], reader: TasksReader, ctx: CallerContext): Promise<void> {
  const { near } = await reachedBlockers(taskId, reader, ctx)
  const wanted = new Set<string>(ids)
  await asControlPlane(() => changeBlockers(taskId, { add: ids, remove: near.map(b => b.id).filter(id => !wanted.has(id)) }, callerActor(ctx)))
}

/**
 * A board's filter as a tool answers it: the parent it names as any parent is named, never by its id alone. One the
 * reader can't open is named because a task here is under it (access.md A14); where none is, as one that isn't there.
 */
export async function toolFilter(filter: BoardFilter, projectKey: string, reader: TasksReader, ctx: CallerContext): Promise<Omit<BoardFilter, 'parentId'> & { parent?: ToolParent | null }> {
  const { parentId, ...rest } = filter
  if (parentId === undefined) return rest
  const pointer = (await taskPointers([parentId], reader.userId)).get(parentId) ?? null
  const named = pointer?.id !== undefined || (await prisma.task.count({ where: { parentId, project: { key: projectKey } } })) > 0
  return { ...rest, parent: named ? toolParent(pointer, `${projectKey}-0`, ctx) : null }
}

/** Whether the caller reaches a project's tasks, to point to one of them: within its confinement, as its person. */
export function opensTasks(ctx: CallerContext): (projectId: string) => Promise<boolean> {
  return async (projectId) => {
    try {
      await requireProjectEntitlement(ctx, projectId, 'Naming a task', 'see tasks')
      return true
    } catch (err) {
      if (err instanceof ControlPlaneError && err.code === 'forbidden') return false
      throw err
    }
  }
}

/** As taskIdOf, passing undefined and null through: left out, or cleared. */
export async function optionalTaskIdOf(words: string | null | undefined, ctx: CallerContext): Promise<string | null | undefined> {
  if (words === undefined || words === null) return words
  return taskIdOf(words, ctx)
}
