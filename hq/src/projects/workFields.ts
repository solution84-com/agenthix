/**
 * What a task's planner may not change (access.md A4, A10): the parts of a task that are its work, and a change to its
 * plan that would change a run. Asked before anything is written, by the page, the tools and a person's connection
 * alike, so a call that mixes the two changes nothing and is told which field stopped it.
 */
import { HttpError, prisma } from 'wasp/server'
import type { TaskState } from '@prisma/client'
import { NOTHING_CHANGED } from './membership'
import { WAITING_START } from './taskQueueing'
import { REWORDED_REASON } from '../agents/taskExecutionReasons'

/** Each field of a task that is its work, as a refusal names it. */
const WORK_FIELDS = {
  assignedAgentId: 'its agent', modelChoice: 'its model', workspaceId: 'its workspace', scheduleAt: 'its start time', queue: 'whether it runs',
  runState: 'its run', executionState: 'what its agent is doing',
} as const satisfies Record<string, string>

const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)
const NEEDS_WORK = `needs the Member or Admin role in this project. A Planner changes the rest of a task. ${NOTHING_CHANGED}`

/**
 * Refuses a task's work fields to someone who doesn't see the work. On a task being made, an empty one is not a choice;
 * on one that exists, clearing it is (`making`).
 */
export function refuseWorkFields(given: object, seesWork: boolean, { making = false } = {}): void {
  if (seesWork) return
  const fields = given as Record<string, unknown>
  const chosen = (v: unknown) => v !== undefined && !(making && (v === null || v === '' || v === false))
  const named = Object.entries(WORK_FIELDS).flatMap(([field, words]) => (chosen(fields[field]) ? [words] : []))
  if (named.length > 0) throw new HttpError(403, `Changing ${list(named)} ${NEEDS_WORK}`)
}

/** A change of plan that may reach a run: where a task goes, its type, or whether it is archived. */
export type PlaceChange = { columnId?: string | null; state?: TaskState | null; typeId?: string | null; isEpic?: boolean; archived?: boolean }

/**
 * Refuses someone who doesn't see the work a change of plan that takes a task's waiting run away, or lets it go on: to
 * Backlog or Done, which takes it out of its agent's line (taskColumnService.ts); to or from a type that is never run;
 * and archiving or bringing back a task with a run in line or a start time, which holds or releases it. A move that
 * leaves the run as it is, and the order, are the plan's. For several tasks, one that can't go stops them all.
 */
export async function refuseChangingRuns(taskIds: string[], change: PlaceChange, seesWork: boolean): Promise<void> {
  if (seesWork || taskIds.length === 0) return
  const waiting = await prisma.task.findMany({
    where: { id: { in: taskIds }, OR: [WAITING_START, { scheduleNextDueAt: { not: null } }] },
    select: { number: true, archived: true, state: true, runState: true, runStateReason: true, type: { select: { kind: true } }, project: { select: { key: true } } },
  })
  if (waiting.length === 0) return
  const [column, type] = await Promise.all([
    change.columnId ? prisma.typeColumn.findUnique({ where: { id: change.columnId }, select: { state: true } }) : null,
    change.typeId ? prisma.taskType.findUnique({ where: { id: change.typeId }, select: { kind: true } }) : null,
  ])
  const state = column?.state ?? change.state ?? null
  const epic = type ? type.kind === 'EPIC' : change.isEpic
  const waits = (t: (typeof waiting)[number]) => t.runState === 'RUN_QUEUED' || (t.runState === 'RUN_BLOCKED' && t.runStateReason === REWORDED_REASON)
  const stopped = waiting.filter(t =>
    (waits(t) && (state === 'BACKLOG' || state === 'DONE') && state !== t.state)
    || (epic !== undefined && epic !== (t.type?.kind === 'EPIC'))
    || (change.archived !== undefined && change.archived !== t.archived))
  if (stopped.length === 0) return
  const keys = list(stopped.map(t => `${t.project.key}-${t.number}`))
  throw new HttpError(403, `Moving or archiving ${keys} now needs a Member or an Admin of this project. ${NOTHING_CHANGED}`)
}
