/**
 * The operations over boards as saved views (adr-0176): the project's boards, one board read, a drop on one, and
 * saving, changing, copying and deleting a saved board. Anyone who plans the project may save and change
 * boards and drop cards (spec Q9); anyone who sees its tasks may read them. A board is named by its id when saved, or by
 * what it is a view of (`projectId`, `kind`, `typeId` or `fieldId`, `filter`) when built in or not yet saved. Each
 * argument is checked here, since Wasp hands an operation whatever the request carried.
 */
import { HttpError, prisma } from 'wasp/server'
import type { BoardDefinition, BoardKind } from '@agenthix/core'
import { choosesWhoTasksAreFor, requireMayPlan, requireSeesTasks, requireTasksReader, seesTasks } from './taskAccess'
import { personActor } from './taskActivity'
import { showsOnlyWork, type BoardCard } from './boardCardService'
import { dropOnBoard as dropOnBoardRecord } from './boardDropService'
import { listBoards, withFilterParents, type ListedBoard } from './boardListService'
import { deleteSavedBoard, duplicateSavedBoard, refuseExecutionBoard, saveBoard as saveBoardRecord, updateSavedBoard } from './boardSaveService'
import { BOARD_NOT_FOUND, readBoard, type BoardRead, type BoardRef } from './boardViewService'
import { readBoardChoices, type BoardChoices } from './boardChoices'
import { readBoardViewsAcrossProjects, type ProjectBoards } from './boardViewsAcrossProjects'

type Ctx = { user?: { id: string } | null }

function userOf(context: Ctx): { id: string } {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user
}

function text(value: unknown, what: string): string {
  if (typeof value !== 'string' || value === '') throw new HttpError(400, `${what} is required`)
  return value
}

const optionalText = (value: unknown, what: string): string | undefined => (value === undefined || value === null ? undefined : text(value, what))

/** Which board: `boardId` for a saved one; otherwise what it is a view of. */
export type BoardArgs = {
  boardId?: string
  projectId?: string
  kind?: BoardKind
  typeId?: string | null
  fieldId?: string | null
  filter?: unknown
}

function refOf(args: BoardArgs): BoardRef {
  if (args.boardId !== undefined) return { boardId: text(args.boardId, 'A board id') }
  return { projectId: text(args.projectId, 'A project id'), kind: args.kind as BoardKind, typeId: args.typeId, fieldId: args.fieldId, filter: args.filter }
}

async function projectOfRef(ref: BoardRef): Promise<string> {
  if (!('boardId' in ref)) return ref.projectId
  const board = await prisma.board.findUnique({ where: { id: ref.boardId }, select: { projectId: true } })
  if (!board) throw new HttpError(404, BOARD_NOT_FOUND)
  return board.projectId
}

async function projectOfSaved(boardId: string): Promise<string> {
  return projectOfRef({ boardId: text(boardId, 'A board id') })
}

const CHANGING_BOARDS = "Changing this project's boards"

/** A saved board changed: to someone who doesn't see the work, one of the execution state is not there. */
async function requireMayPlanBoard(boardId: string, userId: string): Promise<void> {
  const { seesWork } = await requireMayPlan(await projectOfSaved(boardId), userId, CHANGING_BOARDS, BOARD_NOT_FOUND)
  const { view } = await prisma.board.findUniqueOrThrow({ where: { id: boardId }, select: { view: true } })
  if (!seesWork && showsOnlyWork({ kind: view })) throw new HttpError(404, BOARD_NOT_FOUND)
}

// ── Reads ──

export const getBoardViews = async (args: { projectId: string }, context: Ctx): Promise<ListedBoard[]> => {
  const user = userOf(context)
  const projectId = text(args.projectId, 'A project id')
  const { seesWork, mayChooseOwner } = await requireTasksReader(projectId, user.id)
  return withFilterParents(await listBoards(projectId, seesWork, mayChooseOwner), user.id)
}

/** Every board of every project the person was added to, for Boards in the rail. */
export const getBoardViewsAcrossProjects = async (_args: void, context: Ctx): Promise<ProjectBoards[]> => {
  return readBoardViewsAcrossProjects(userOf(context).id)
}

/** What a board's Columns menu and filters choose from. */
export const getBoardChoices = async (args: { projectId: string }, context: Ctx): Promise<BoardChoices> => {
  const user = userOf(context)
  const projectId = text(args.projectId, 'A project id')
  await requireSeesTasks(projectId, user.id)
  return readBoardChoices(projectId, user.id)
}

export const getBoardView = async (args: BoardArgs, context: Ctx): Promise<BoardRead> => {
  const user = userOf(context)
  const ref = refOf(args)
  return readBoard(ref, await requireTasksReader(await projectOfRef(ref), user.id, BOARD_NOT_FOUND))
}

// ── A drop ──

export type DropOnBoardArgs = BoardArgs & { taskId: string; column: string; afterTaskId?: string | null; beforeTaskId?: string | null }

/** Drops a card on a board's column, after (or before) the visible card next to it. */
export const dropOnBoard = async (args: DropOnBoardArgs, context: Ctx): Promise<BoardCard> => {
  const user = userOf(context)
  const ref = refOf(args)
  const projectId = await projectOfRef(ref)
  const planner = await requireMayPlan(projectId, user.id, 'Moving this task', BOARD_NOT_FOUND)
  // The card it answers with says whether it needs them, as the board they dropped it on does.
  const mayChooseOwner = await choosesWhoTasksAreFor(projectId, user.id)
  return dropOnBoardRecord(ref, {
    taskId: text(args.taskId, 'A task id'),
    column: text(args.column, 'A column'),
    afterTaskId: optionalText(args.afterTaskId, 'afterTaskId'),
    beforeTaskId: optionalText(args.beforeTaskId, 'beforeTaskId'),
  }, personActor(user.id), { ...planner, mayChooseOwner })
}

// ── Saved boards ──

export const saveBoardView = async (
  args: { projectId: string; name: string; kind: BoardKind; typeId?: string | null; fieldId?: string | null; filter?: unknown },
  context: Ctx,
): Promise<BoardDefinition> => {
  const user = userOf(context)
  const projectId = text(args.projectId, 'A project id')
  const { seesWork } = await requireMayPlan(projectId, user.id, CHANGING_BOARDS)
  refuseExecutionBoard(args.kind, seesWork)
  return saveBoardRecord({ projectId, name: args.name, kind: args.kind, typeId: args.typeId, fieldId: args.fieldId, filter: args.filter }, opened => seesTasks(opened, user.id))
}

export const updateBoardView = async (args: { boardId: string; name?: string; filter?: unknown }, context: Ctx): Promise<BoardDefinition> => {
  const user = userOf(context)
  await requireMayPlanBoard(args.boardId, user.id)
  return updateSavedBoard(args.boardId, { name: args.name, filter: args.filter }, projectId => seesTasks(projectId, user.id))
}

export const duplicateBoardView = async (args: { boardId: string }, context: Ctx): Promise<BoardDefinition> => {
  const user = userOf(context)
  await requireMayPlanBoard(args.boardId, user.id)
  return duplicateSavedBoard(args.boardId)
}

export const deleteBoardView = async (args: { boardId: string }, context: Ctx): Promise<void> => {
  const user = userOf(context)
  await requireMayPlanBoard(args.boardId, user.id)
  await deleteSavedBoard(args.boardId)
}
