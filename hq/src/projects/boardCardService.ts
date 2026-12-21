/**
 * A task as a board, a sprint and the planning lists show it (spec "Decided on the designs", board cards): its key,
 * title and priority; its type (a mark before the key on a board that mixes types); its column's name; its agent,
 * whose avatar's ring is the execution state (D18); and whether it needs the person. In the project's rank order,
 * the order every board sorts by (D14). The rank itself is never sent: it is never shown.
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import {
  isBoardColour, type AgentRef, type BoardKind, type ExecutionState, type TaskPointer, type TaskState, type TaskTypeRef, type TypeColumnRef,
} from '@agenthix/core'
import { rowNeedsYou, type BoardTaskRow } from './boardViewRules'
import { parentOf, type ParentPointers } from './planning/pointers'

export type BoardCard = {
  id: string
  number: number
  /** "WEB-14". */
  key: string
  title: string
  priority: 'LOW' | 'MEDIUM' | 'HIGH'
  type: TaskTypeRef | null
  column: TypeColumnRef | null
  state: TaskState
  /** Null to someone who doesn't see the project's work. */
  executionState: ExecutionState | null
  agent: (AgentRef & { avatarUrl: string | null }) | null
  sprintId: string | null
  parent: TaskPointer | null
  needsYou: boolean
  /** On a board, where it has subtasks: how many of everything beneath it are done, at every level, of how many. */
  progress?: { done: number; total: number }
}

export const CARD_SELECT = {
  id: true, number: true, title: true, priority: true, state: true, executionState: true, runStateReason: true, sprintId: true, parentId: true,
  typeId: true, columnId: true, assignedAgentId: true,
  type: { select: { id: true, name: true, icon: true, kind: true } },
  typeColumn: { select: { id: true, name: true, colour: true, state: true } },
  assignedAgent: { select: { id: true, name: true, handle: true, avatarUrl: true } },
  project: { select: { key: true } },
} satisfies Prisma.TaskSelect

export type CardRow = Prisma.TaskGetPayload<{ select: typeof CARD_SELECT }>

/** A board of the execution state shows only what agents do, so it is there only for who sees the work. */
export const showsOnlyWork = (board: { kind: BoardKind }): boolean => board.kind === 'EXECUTION'

/** The project's rank, then the number for tasks of equal or no rank, so the order never shifts between reads. */
export const RANK_ORDER = [{ rank: { sort: 'asc', nulls: 'last' } }, { number: 'asc' }] satisfies Prisma.TaskOrderByWithRelationInput[]

export function boardRowOf(t: CardRow, optionId?: string | null): BoardTaskRow {
  return {
    id: t.id, typeId: t.typeId, columnId: t.columnId, state: t.state,
    executionState: t.executionState, runStateReason: t.runStateReason, sprintId: t.sprintId, parentId: t.parentId, assignedAgentId: t.assignedAgentId,
    ...(optionId !== undefined ? { optionId } : {}),
  }
}

/**
 * `seesWork`: whether the reader reads the project's work; to anyone else a card says nothing of what its agent is doing.
 * `parents`: as they are shown them. `projectAdmin`: the reader says who the project's tasks are for (rowNeedsYou).
 */
export function boardCard(t: CardRow, seesWork: boolean, parents: ParentPointers, projectAdmin = false): BoardCard {
  return {
    id: t.id, number: t.number, key: `${t.project.key}-${t.number}`, title: t.title, priority: t.priority,
    type: t.type, state: t.state, executionState: seesWork ? t.executionState : null, sprintId: t.sprintId, parent: parentOf(t, parents),
    column: t.typeColumn ? { ...t.typeColumn, colour: isBoardColour(t.typeColumn.colour) ? t.typeColumn.colour : 'neutral' } : null,
    agent: t.assignedAgent,
    needsYou: seesWork && rowNeedsYou(t, projectAdmin),
  }
}

/** The tasks `where` selects, as cards, in rank order. Archived tasks are left out unless `where` says otherwise. */
export async function readCards(where: Prisma.TaskWhereInput): Promise<CardRow[]> {
  return prisma.task.findMany({ where: { archived: false, ...where }, select: CARD_SELECT, orderBy: RANK_ORDER })
}
