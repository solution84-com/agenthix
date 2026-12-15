/**
 * A project's milestones (records.md RM2, RM3; roadmap.md RD11): a name, a date if it has one, and what it is. A task of
 * any type, in any project, may be due for one; one with none of its own takes its nearest ancestor's (`progress.ts`).
 * Once released it is read-only and takes no more tasks, until it is reopened. No auth: the callers ask who may.
 */
import { prisma, HttpError } from 'wasp/server'
import type { Milestone, Prisma } from '@prisma/client'
import { triggerSnapshotPush } from '../../server/dashboard/debouncedPush'
import { notifyBoardsOfTasks, notifyMilestones, notifyProjectBoards, projectsShowingMilestones } from '../boardNotify'
import { NOTHING_CHANGED } from '../membership'
import { planDates } from '../planSpan'
import { nextPlaceNumber } from '../placeNumber'
import { recordTaskActivity, type TaskActor } from '../taskActivity'
import { atOnce } from './atOnce'
import { recordMilestoneActivity, type MilestoneActivityDetail } from './milestoneActivity'

export const MILESTONE_NOT_FOUND = 'Milestone not found'
const NAME_MAX = 200
export const MILESTONE_KEY = /^([A-Z]{2,6})-(\d{1,9})$/

function milestoneName(name: unknown): string {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (!trimmed) throw new HttpError(400, 'A milestone needs a name')
  if (trimmed.length > NAME_MAX) throw new HttpError(400, `A milestone's name is at most ${NAME_MAX} characters`)
  return trimmed
}

const milestoneDate = (date: string | null): Date | null => (date === null ? null : planDates({ planStart: date }).planStart ?? null)

function milestoneDescription(description: unknown): string | null {
  if (description !== null && typeof description !== 'string') throw new HttpError(400, "A milestone's description is text")
  return description?.trim() || null
}

export type MilestoneFields = { name: string; /** `YYYY-MM-DD`; null or left out, it has none yet. */ date?: string | null; description?: string | null }

export async function createMilestone(params: { projectId: string } & MilestoneFields, actor: TaskActor) {
  const { projectId } = params
  const data = {
    projectId, name: milestoneName(params.name), date: milestoneDate(params.date ?? null), description: milestoneDescription(params.description ?? null),
  }
  const made = await prisma.$transaction(async (tx) => {
    const milestone = await tx.milestone.create({ data: { ...data, number: await nextPlaceNumber(tx, projectId) } })
    await recordMilestoneActivity(tx, [{ milestoneId: milestone.id, kind: 'CREATED' }], actor)
    return milestone
  })
  await notifyMilestones(made.id)
  return made
}

const readOnly = (name: string) => `${name} has been released, so it doesn't change. Reopen it first. ${NOTHING_CHANGED}`

/**
 * The milestone as it is now, held until the transaction ends, so what is checked and recorded of it is what is changed.
 * Not its key: a task put on it meanwhile, which holds that task, doesn't wait for this one and this one for it.
 */
async function held(tx: Prisma.TransactionClient, milestoneId: string): Promise<Milestone> {
  await tx.$queryRaw`SELECT id FROM "Milestone" WHERE id = ${milestoneId} FOR NO KEY UPDATE`
  const milestone = await tx.milestone.findUnique({ where: { id: milestoneId } })
  if (!milestone) throw new HttpError(404, MILESTONE_NOT_FOUND)
  return milestone
}

async function heldNotReleased(tx: Prisma.TransactionClient, milestoneId: string): Promise<Milestone> {
  const milestone = await held(tx, milestoneId)
  if (milestone.releasedAt !== null) throw new HttpError(409, readOnly(milestone.name))
  return milestone
}

const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null

export async function updateMilestone(params: { milestoneId: string } & Partial<MilestoneFields>, actor: TaskActor) {
  const data: { name?: string; date?: Date | null; description?: string | null } = {}
  if (params.name !== undefined) data.name = milestoneName(params.name)
  if (params.date !== undefined) data.date = milestoneDate(params.date)
  if (params.description !== undefined) data.description = milestoneDescription(params.description)
  const changed = await prisma.$transaction(async (tx) => {
    const before = await heldNotReleased(tx, params.milestoneId)
    const after = await tx.milestone.update({ where: { id: before.id }, data })
    const detail: MilestoneActivityDetail = {
      ...(before.name !== after.name ? { name: { from: before.name, to: after.name } } : {}),
      ...(day(before.date) !== day(after.date) ? { date: { from: day(before.date), to: day(after.date) } } : {}),
    }
    const fields = [...(detail.name ? ['name' as const] : []), ...(detail.date ? ['date' as const] : []), ...(before.description !== after.description ? ['description' as const] : [])]
    if (fields.length > 0) await recordMilestoneActivity(tx, [{ milestoneId: before.id, kind: 'EDITED', detail: { fields, ...detail } }], actor)
    return after
  })
  await notifyMilestones(changed.id)
  return changed
}

/** What is in it stays as it is (RD11). `userId`: the person who released it, or whose agent did. */
export async function releaseMilestone(milestoneId: string, userId: string, actor: TaskActor) {
  const released = await prisma.$transaction(async (tx) => {
    await heldNotReleased(tx, milestoneId)
    await recordMilestoneActivity(tx, [{ milestoneId, kind: 'RELEASED' }], actor)
    return tx.milestone.update({ where: { id: milestoneId }, data: { releasedAt: new Date(), releasedById: userId } })
  })
  await notifyMilestones(milestoneId)
  return released
}

export async function reopenMilestone(milestoneId: string, actor: TaskActor) {
  const reopened = await prisma.$transaction(async (tx) => {
    const milestone = await held(tx, milestoneId)
    if (milestone.releasedAt === null) throw new HttpError(409, `${milestone.name} has not been released. ${NOTHING_CHANGED}`)
    await recordMilestoneActivity(tx, [{ milestoneId, kind: 'REOPENED' }], actor)
    return tx.milestone.update({ where: { id: milestoneId }, data: { releasedAt: null, releasedById: null } })
  })
  await notifyMilestones(milestoneId)
  return reopened
}

/** What was due for it stays, due for no milestone of its own (RM13); its activity goes with it. */
export async function deleteMilestone(milestoneId: string) {
  const showedIt = await projectsShowingMilestones([milestoneId])
  await atOnce(() => prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Task" WHERE "milestoneId" = ${milestoneId} ORDER BY id FOR NO KEY UPDATE`
    await heldNotReleased(tx, milestoneId)
    await tx.milestone.delete({ where: { id: milestoneId } })
  }), MILESTONE_NOT_FOUND)
  await notifyProjectBoards(showedIt)
}

export async function projectOfMilestone(milestoneId: string): Promise<string> {
  const m = typeof milestoneId === 'string' && milestoneId ? await prisma.milestone.findUnique({ where: { id: milestoneId }, select: { projectId: true } }) : null
  if (!m) throw new HttpError(404, MILESTONE_NOT_FOUND)
  return m.projectId
}

const JOINING = { name: true, releasedAt: true, project: { select: { closedAt: true } } } as const

/** A milestone someone names by its id or its key: one whose project's tasks they see, as `opens` answers, else null. */
export async function milestoneNamed(words: unknown, opens: (projectId: string) => Promise<boolean>) {
  if (typeof words !== 'string') throw new HttpError(400, `A milestone is named by its key or its id. ${NOTHING_CHANGED}`)
  const given = words.trim(), key = MILESTONE_KEY.exec(given.toUpperCase())
  const milestone = await prisma.milestone.findFirst({
    where: key ? { number: Number(key[2]), project: { key: key[1]! } } : { id: given },
    select: { id: true, projectId: true, ...JOINING },
  })
  return milestone && (await opens(milestone.projectId)) ? milestone : null
}

declare const checked: unique symbol
/** A milestone its chooser may put a task on: made only by `checkedMilestone`, so no path to a task's plan skips the question. */
export type CheckedMilestoneId = string & { readonly [checked]: true }

/**
 * A milestone someone puts a task on (access.md A15): one they can open, not released and not of a closed project, unless
 * the task is on it already. One they can't open is not there.
 */
export async function checkedMilestone(
  words: string | null | undefined, opens: (projectId: string) => Promise<boolean>, taskId?: string,
): Promise<CheckedMilestoneId | null | undefined> {
  if (words === undefined || words === null) return words
  const milestone = await milestoneNamed(words, opens)
  if (!milestone) throw new HttpError(404, `${MILESTONE_NOT_FOUND}. ${NOTHING_CHANGED}`)
  if (!taskId || (await prisma.task.count({ where: { id: taskId, milestoneId: milestone.id } })) === 0) refuseJoining(milestone)
  return milestone.id as CheckedMilestoneId
}

/** Released, it takes no more tasks (RD11), and neither does one of a closed project, where nothing changes. */
function refuseJoining(m: { name: string; releasedAt: Date | null; project: { closedAt: Date | null } }): void {
  if (m.releasedAt !== null) throw new HttpError(409, `${m.name} has been released, so it takes no more tasks. Reopen it first, or choose another. ${NOTHING_CHANGED}`)
  if (m.project.closedAt !== null) throw new HttpError(409, `${m.name} is in a closed project, so it takes no more tasks. Choose another. ${NOTHING_CHANGED}`)
}

/**
 * Asked again where a task is put on it, with the milestone held as it is until that is written: one released, or gone,
 * since `checkedMilestone` takes nothing.
 */
export async function holdToJoin(tx: Prisma.TransactionClient, milestoneId: CheckedMilestoneId): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Milestone" WHERE id = ${milestoneId} FOR SHARE`
  const milestone = await tx.milestone.findUnique({ where: { id: milestoneId }, select: JOINING })
  if (!milestone) throw new HttpError(404, `${MILESTONE_NOT_FOUND}. ${NOTHING_CHANGED}`)
  refuseJoining(milestone)
}

/** Takes these tasks off the milestone, from its side: each stays in its project, and both sides' Activity says who did it. */
export async function takeOffMilestone(milestoneId: string, taskIds: string[], actor: TaskActor): Promise<number> {
  const taken = await atOnce(() => prisma.$transaction(async (tx) => {
    const on = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Task" WHERE id = ANY(${taskIds}::text[]) AND "milestoneId" = ${milestoneId} ORDER BY id FOR NO KEY UPDATE`
    await heldNotReleased(tx, milestoneId)
    const ids = on.map(t => t.id)
    await tx.task.updateMany({ where: { id: { in: ids } }, data: { milestoneId: null } })
    await recordMilestoneActivity(tx, ids.map(taskId => ({ milestoneId, kind: 'TASK_TAKEN_OFF' as const, taskId })), actor)
    return ids
  }), MILESTONE_NOT_FOUND)
  await recordTaskActivity(taken.map(taskId => ({ taskId, kind: 'EDITED' as const, actor, detail: { fields: ['milestoneId'] } })))
  await notifyBoardsOfTasks(taken)
  await notifyMilestones(milestoneId)
  triggerSnapshotPush()
  return taken.length
}
