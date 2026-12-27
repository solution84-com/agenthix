/**
 * Board and sprint operations — control-plane service layer. See taskOps.ts's header for the shared conventions.
 *
 * A board is a saved view of a project's tasks (adr-0176): two are built in (STATE, EXECUTION) and any other is
 * saved by someone who works in the project. A board holds no task, so an agent moves a card by changing the task
 * (update_task). A sprint is the project's (spec D8, D13): one series, started and finished only explicitly (N7), a
 * finish saying where the tasks not done go and starting none. Each call goes through the services the Boards and Sprints screens use, as the person the
 * call is for.
 */
import { prisma } from 'wasp/server'
import type { BoardKind } from '@agenthix/core'
import { ControlPlaneError, type CallerContext } from './types'
import { requireProjectEntitlement, requireSeen, type ProjectUse } from './authorize'
import { callerActor } from './runOnBehalfOf'
import { asControlPlane } from './asControlPlane'
import { filterParentOf, opensTasks, toolFilter, toolTaskOfCard } from './taskToolShapes'
import { listBoards } from '../../projects/boardListService'
import { BOARD_NOT_FOUND, readBoard, type BoardRef } from '../../projects/boardViewService'
import { refuseExecutionBoard, saveBoard } from '../../projects/boardSaveService'
import { listTaskTypes } from '../../projects/taskTypeService'
import { listOrgTaskTypes } from '../../projects/orgTaskTypes'
import { listCustomFields } from '../../projects/fieldService'
import { readProjectSprints, type SprintSummary } from '../../projects/projectSprintView'
import { SPRINT_NOT_FOUND, sprintOf, updateProjectSprint } from '../../projects/projectSprintService'
import { finishProjectSprint, startProjectSprint, unfinishedGoTo } from '../../projects/sprintTurn'
import type { TasksReader } from '../../projects/taskAccess'
import { sprintTitle } from '../../projects/sprintSeries'

export { asControlPlane } from './asControlPlane'

const day = (d: Date) => d.toISOString().slice(0, 10)

function sprintOut(s: Pick<SprintSummary, 'id' | 'number' | 'name' | 'startDate' | 'finishDate' | 'finishedAt'>) {
  return { sprintId: s.id, number: s.number, title: sprintTitle(s), startDate: day(s.startDate), lastDay: day(s.finishDate), finished: s.finishedAt !== null }
}

// ── list_boards ───────────────────────────────────────────────────────────────

export async function listBoardsOp(ctx: CallerContext, args: { projectId: string }) {
  const reader = await requireProjectEntitlement(ctx, args.projectId, 'list_boards', 'see tasks')
  const [project, boards, own, org, fields, sprints] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: args.projectId }, select: { key: true } }),
    listBoards(args.projectId, reader.seesWork),
    listTaskTypes(args.projectId),
    listOrgTaskTypes(),
    listCustomFields(args.projectId),
    readProjectSprints(args.projectId, reader),
  ])
  const filters = await Promise.all(boards.map(b => toolFilter(b.filter, project.key, reader, ctx)))
  return {
    boards: boards.map((b, i) => ({
      boardId: b.id, kind: b.kind, name: b.name, builtIn: b.builtIn,
      ...(b.typeId ? { typeId: b.typeId } : {}), ...(b.fieldId ? { fieldId: b.fieldId } : {}),
      ...(Object.keys(b.filter).length > 0 ? { filter: filters[i] } : {}),
      columns: b.spread.map(c => ({ name: c.name, tasks: c.count })),
    })),
    // The project's own types, then the organisation's (`organisation: true`), which every project offers.
    types: [...own, ...org].map(t => ({
      typeId: t.id, name: t.name, kind: t.kind, ...(t.projectId === null ? { organisation: true } : {}),
      columns: t.columns.map(c => ({ columnId: c.id, name: c.name, state: c.state, ...(c.defaultForState ? { defaultForState: true } : {}) })),
    })),
    fields: fields.map(f => ({ fieldId: f.id, name: f.name, options: f.options.map(o => ({ optionId: o.id, name: o.name })) })),
    sprints: {
      current: sprints.current ? { ...sprintOut(sprints.current), daysLeft: sprints.current.daysLeft, daysOverdue: sprints.current.daysOverdue } : null,
      upcoming: sprints.upcoming.map(sprintOut),
      lengthDays: sprints.lengthDays,
    },
  }
}

// ── get_board ─────────────────────────────────────────────────────────────────

export type BoardToolArgs = { projectId: string; boardId?: string; kind?: 'STATE' | 'EXECUTION' }

/** Which board the arguments name, checked to be in the project the caller names and may reach. */
async function boardRefOf(ctx: CallerContext, args: BoardToolArgs, what: string, use: ProjectUse): Promise<{ ref: BoardRef; reader: TasksReader }> {
  const reader = await requireProjectEntitlement(ctx, args.projectId, what, use)
  if (args.boardId) {
    const board = await prisma.board.findUnique({ where: { id: args.boardId }, select: { projectId: true, view: true } })
    // A board of another project reads as no board at all.
    if (!board?.view || board.projectId !== args.projectId) throw new ControlPlaneError('not_found', `${BOARD_NOT_FOUND}: list_boards lists this project's boards`)
    return { ref: { boardId: args.boardId }, reader }
  }
  if (args.kind !== 'STATE' && args.kind !== 'EXECUTION') {
    throw new ControlPlaneError('invalid', 'Name a saved board by its boardId, or a built-in one by kind: STATE or EXECUTION')
  }
  return { ref: { projectId: args.projectId, kind: args.kind as BoardKind }, reader }
}

/** A board read as a tool answers it: its columns in order, each with its tasks in the project's order. */
export async function readBoardForTool(ctx: CallerContext, args: BoardToolArgs, what: string) {
  const { ref, reader } = await boardRefOf(ctx, args, what, 'see tasks')
  const read = await asControlPlane(() => readBoard(ref, reader))
  const { key } = await prisma.project.findUniqueOrThrow({ where: { id: args.projectId }, select: { key: true } })
  const { filter } = read.board.spec
  return {
    board: {
      boardId: read.board.id, name: read.board.name, kind: read.board.spec.kind, builtIn: read.board.builtIn,
      ...(read.board.typeName ? { type: read.board.typeName } : {}), ...(read.board.fieldName ? { field: read.board.fieldName } : {}),
      ...(Object.keys(filter).length > 0 ? { filter: await toolFilter(filter, key, reader, ctx) } : {}),
      // What dropping a card here would change, so the agent knows which update_task argument moves it.
      moves: read.board.readOnly ? 'nothing: it shows what agents are doing' : read.board.spec.kind === 'FIELD' ? 'the field value' : read.board.spec.kind === 'TYPE' ? 'the status' : 'the task state',
    },
    columns: read.columns.map(c => ({
      key: c.key, name: c.name, ...(c.state ? { state: c.state } : {}), count: c.count,
      tasks: c.cards.map(card => toolTaskOfCard(card, ctx)),
    })),
    shown: read.shownCount, total: read.totalCount,
  }
}

export async function getBoardOp(ctx: CallerContext, args: BoardToolArgs) {
  return readBoardForTool(ctx, args, 'get_board')
}

// ── create_board ──────────────────────────────────────────────────────────────

interface CreateBoardArgs {
  projectId: string
  name: string
  kind: BoardKind
  typeId?: string
  fieldId?: string
  sprintId?: string
  /** A task's key or id: only its subtasks. */
  parent?: string
  agentId?: string
}

// The browser's rule (boardViewOperations.ts): someone who plans the project may save a board (spec Q9).
export async function createBoardOp(ctx: CallerContext, args: CreateBoardArgs) {
  const { seesWork } = await requireProjectEntitlement(ctx, args.projectId, 'create_board', 'plan')
  await asControlPlane(async () => refuseExecutionBoard(args.kind, seesWork))
  const parentId = await filterParentOf(args.parent, ctx)
  const filter = {
    ...(args.sprintId ? { sprint: args.sprintId === 'current' ? { current: true as const } : { sprintId: args.sprintId } } : {}),
    ...(parentId ? { parentId } : {}),
    ...(args.agentId ? { agentId: args.agentId } : {}),
  }
  const board = await asControlPlane(() => saveBoard({
    projectId: args.projectId, name: args.name, kind: args.kind, typeId: args.typeId ?? null, fieldId: args.fieldId ?? null, filter,
  }, opensTasks(ctx)))
  return { success: true, boardId: board.id, name: board.name, kind: board.kind, message: `Board '${board.name}' saved` }
}

// ── finish_sprint / start_sprint / rename_sprint ──────────────────────────────

/** Finishes the project's sprint in progress; nothing starts, so a repeated call finds none and is refused. */
export async function finishSprintOp(ctx: CallerContext, args: { projectId: string; unfinished?: string }) {
  await requireProjectEntitlement(ctx, args.projectId, 'finish_sprint', 'plan')
  const unfinished = await asControlPlane(async () => unfinishedGoTo(args.unfinished))
  const result = await asControlPlane(() => finishProjectSprint(args.projectId, unfinished, callerActor(ctx)))
  return {
    success: true,
    finished: sprintOut(result.finished),
    next: sprintOut(result.next),
    inProgress: null,
    unfinished: result.unfinished,
    movedTaskIds: result.movedTaskIds,
  }
}

/** Starts a planned sprint of the project, the next by default, while none is in progress. */
export async function startSprintOp(ctx: CallerContext, args: { projectId: string; sprintId?: string }) {
  await requireProjectEntitlement(ctx, args.projectId, 'start_sprint', 'plan')
  const started = await asControlPlane(() => startProjectSprint(args.projectId, args.sprintId, callerActor(ctx)))
  return { success: true, inProgress: sprintOut(started) }
}

export async function renameSprintOp(ctx: CallerContext, args: { sprintId: string; name: string | null }) {
  const sprint = await asControlPlane(() => sprintOf(args.sprintId))
  await requireSeen(ctx, sprint.projectId, 'rename_sprint', SPRINT_NOT_FOUND)
  await requireProjectEntitlement(ctx, sprint.projectId, 'rename_sprint', 'plan')
  const renamed = await asControlPlane(() => updateProjectSprint(args.sprintId, { name: args.name }))
  return { success: true, sprint: sprintOut(renamed) }
}
