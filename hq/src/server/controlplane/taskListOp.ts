/**
 * list_tasks — a project's tasks in its one order (rank, spec D14), the order an agent's Start follows, as the board
 * cards show them (boardCardService.ts). One project at a time, which the caller must be able to see; a run confined
 * to its project reaches only that one (requireProjectEntitlement checks both). A page holds at most LIST_TASKS_MAX;
 * `nextCursor` names the last task given, and the next page starts after it in the same order (rank, ties by number,
 * unranked last), so a task moved or added meanwhile is never given twice. Each row carries the task's labels, and
 * `label` keeps the tasks that have that one label, as written.
 */
import { operationalIn, readPlanAbove } from '../../projects/planning/planRead'
import { operationalOf } from '../../projects/planning/progress'
import { prisma } from 'wasp/server'
import type { Prisma, TaskState, TaskExecutionState } from '@prisma/client'
import { LIST_TASKS_MAX } from '@agenthix/core'
import type { CallerContext } from './types'
import { ControlPlaneError } from './types'
import { requireProjectEntitlement } from './authorize'
import { CARD_SELECT, RANK_ORDER } from '../../projects/boardCardService'
import { currentSprintId } from '../../projects/boardViewService'
import { filterParentOf, toolTasks } from './taskToolShapes'
import { decodeCursor, encodeCursor } from '../pageCursor'
import { allProductNodes } from '../../products/projectProducts'
import { subtreeIds } from '../../products/productTree'

interface ListTasksArgs {
  projectId: string
  typeId?: string
  state?: TaskState
  executionState?: TaskExecutionState
  /** A sprint's id, or "current". */
  sprintId?: string
  /** A task's key or id: its subtasks here. */
  parent?: string
  assignedAgentId?: string
  optionId?: string
  /** A product's id: tasks that name it or a product under it. */
  productId?: string
  /** One label, matched exactly. */
  label?: string
  /** Operational, by itself or from above; false, the rest. */
  operational?: boolean
  includeArchived?: boolean
  limit?: number
  /** The last page's nextCursor. */
  cursor?: string
}

const DEFAULT_LIMIT = 50
const BAD_CURSOR = 'That cursor is not one list_tasks gave: pass the nextCursor of the last page, or leave it out to start from the first task'

type Cursor = { r: string | null; n: number }

const isCursor = (v: unknown): v is Cursor =>
  typeof v === 'object' && v !== null && ((v as Cursor).r === null || typeof (v as Cursor).r === 'string') && Number.isInteger((v as Cursor).n)

function readCursor(raw: unknown): Cursor {
  const cursor = decodeCursor(raw, isCursor)
  if (!cursor) throw new ControlPlaneError('invalid', BAD_CURSOR)
  return cursor
}

/** The tasks after the cursor's in RANK_ORDER: a higher rank, the same rank and a higher number, then the unranked. */
function after({ r, n }: Cursor): Prisma.TaskWhereInput {
  if (r === null) return { rank: null, number: { gt: n } }
  return { OR: [{ rank: { gt: r } }, { rank: r, number: { gt: n } }, { rank: null }] }
}

export async function listTasksOp(ctx: CallerContext, args: ListTasksArgs) {
  if (typeof args.projectId !== 'string' || !args.projectId) {
    throw new ControlPlaneError('invalid', 'Name the project, by its key or id: list_projects lists them')
  }
  const reader = await requireProjectEntitlement(ctx, args.projectId, 'list_tasks', 'see tasks')
  if (args.executionState && !reader.seesWork) {
    throw new ControlPlaneError('forbidden', "Listing by executionState needs the Member or Admin role in this project: it is what agents are doing. Leave it out to list its tasks.")
  }
  const where: Prisma.TaskWhereInput = { projectId: args.projectId }
  if (!args.includeArchived) where.archived = false
  if (args.typeId) where.typeId = args.typeId
  if (args.state) where.state = args.state
  if (args.executionState) where.executionState = args.executionState
  if (args.assignedAgentId) where.assignedAgentId = args.assignedAgentId
  if (args.optionId) where.fieldValues = { some: { optionId: args.optionId } }
  // labels is a JSON list of strings: containment matches one element exactly, never part of one.
  if (args.label !== undefined) where.labels = { array_contains: [args.label] }
  if (args.operational !== undefined) {
    const ids = await operationalIn([args.projectId])
    where.id = args.operational ? { in: ids } : { notIn: ids }
  }
  if (args.parent) where.parentId = await filterParentOf(args.parent, ctx)
  if (args.productId !== undefined) {
    if (typeof args.productId !== 'string' || !args.productId) throw new ControlPlaneError('invalid', 'Name the product by its id: list_products lists them')
    where.products = { some: { productId: { in: [...subtreeIds(await allProductNodes(), args.productId)] } } }
  }
  if (args.sprintId === 'current') {
    const current = await currentSprintId(args.projectId)
    if (!current) return { tasks: [], total: 0, nextCursor: null, note: 'No sprint is in progress in this project.' }
    where.sprintId = current
  } else if (args.sprintId) where.sprintId = args.sprintId

  const limit = Math.min(Math.max(args.limit ?? DEFAULT_LIMIT, 1), LIST_TASKS_MAX)
  const page: Prisma.TaskWhereInput = args.cursor !== undefined ? { AND: [where, after(readCursor(args.cursor))] } : where
  const [found, total, fromHere] = await Promise.all([
    prisma.task.findMany({ where: page, select: { ...CARD_SELECT, rank: true, labels: true }, orderBy: RANK_ORDER, take: limit + 1 }),
    prisma.task.count({ where }),
    args.cursor !== undefined ? prisma.task.count({ where: page }) : null,
  ])
  const rows = found.slice(0, limit)
  const last = rows[rows.length - 1]!
  const nextCursor = found.length > limit ? encodeCursor({ r: last.rank, n: last.number } satisfies Cursor) : null
  const first = total - (fromHere ?? total) + 1
  const note = total > rows.length
    ? `Tasks ${first} to ${first + rows.length - 1} of ${total}, in the project's order${nextCursor ? '; for the rest, call again with cursor set to nextCursor' : ''}`
    : null
  const above = await readPlanAbove(rows.map(r => r.id))
  const tasks = (await toolTasks(rows, reader, ctx)).map((task, i) => ({ ...task, labels: labelsOf(rows[i]!.labels), ...(operationalOf(above, rows[i]!.id) ? { operational: true } : {}) }))
  return { tasks, total, nextCursor, ...(note ? { note } : {}) }
}

function labelsOf(stored: Prisma.JsonValue): string[] {
  return Array.isArray(stored) ? stored.filter((l): l is string => typeof l === 'string') : []
}
