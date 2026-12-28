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
import { recordEvent } from '../../events/record'
import { recordTaskActivity, type TaskActor } from '../taskActivity'
import { atOnce } from './atOnce'
import { recordMilestoneActivity, recordMilestoneMove, type MilestoneActivityDetail } from './milestoneActivity'
import { refuseAcross } from './privateTasks'
import { heldForWordsBrought, rewordedWithMilestone } from '../taskWords'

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
    await recordEvent(tx, projectId, { kind: 'MILESTONE_CREATED', milestone }, actor)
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

/** The fields a change names, checked: a caller that does something first (a reopen) checks them before it. */
export function checkedMilestoneFields(params: Partial<MilestoneFields>): { name?: string; date?: Date | null; description?: string | null } {
  const data: { name?: string; date?: Date | null; description?: string | null } = {}
  if (params.name !== undefined) data.name = milestoneName(params.name)
  if (params.date !== undefined) data.date = milestoneDate(params.date)
  if (params.description !== undefined) data.description = milestoneDescription(params.description)
  return data
}

/** `by`: the person the change is made by or for; a new name holds the tasks due for it whose work they can't see. */
export async function updateMilestone(params: { milestoneId: string } & Partial<MilestoneFields>, actor: TaskActor, by?: { userId: string }) {
  const data = checkedMilestoneFields(params)
  const changed = await prisma.$transaction(async (tx) => {
    const before = await heldNotReleased(tx, params.milestoneId)
    const after = await tx.milestone.update({ where: { id: before.id }, data })
    const detail: MilestoneActivityDetail = {
      ...(before.name !== after.name ? { name: { from: before.name, to: after.name } } : {}),
      ...(day(before.date) !== day(after.date) ? { date: { from: day(before.date), to: day(after.date) } } : {}),
    }
    const fields = [...(detail.name ? ['name' as const] : []), ...(detail.date ? ['date' as const] : []), ...(before.description !== after.description ? ['description' as const] : [])]
    if (fields.length > 0) await recordMilestoneActivity(tx, [{ milestoneId: before.id, kind: 'EDITED', detail: { fields, ...detail } }], actor)
    if (detail.date) await recordEvent(tx, before.projectId, { kind: 'MILESTONE_MOVED', milestone: after, from: before.date }, actor)
    if (detail.name && by) await rewordedWithMilestone(tx, before.id, by.userId)
    return after
  })
  await notifyMilestones(changed.id)
  return changed
}

/** What is in it stays as it is (RD11). `userId`: the person who released it, or whose agent did. */
export async function releaseMilestone(milestoneId: string, userId: string, actor: TaskActor) {
  const released = await prisma.$transaction(async (tx) => {
    const milestone = await heldNotReleased(tx, milestoneId)
    await recordMilestoneActivity(tx, [{ milestoneId, kind: 'RELEASED' }], actor)
    await recordEvent(tx, milestone.projectId, { kind: 'MILESTONE_RELEASED', milestone }, actor)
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

const JOINING = { name: true, releasedAt: true, project: { select: { closedAt: true, personalOwnerId: true } } } as const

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
 * A milestone someone puts a task on (access.md A15): one they can open, not released and not of a closed project, and for a
 * private task of theirs one of their own, and for any other one that isn't, unless the task is on it already. One they can't open is not there. `taskId`: one
 * they were found to plan.
 */
export async function checkedMilestone(
  words: string | null | undefined, opens: (projectId: string) => Promise<boolean>, taskId?: string,
): Promise<CheckedMilestoneId | null | undefined> {
  if (words === undefined || words === null) return words
  const milestone = await milestoneNamed(words, opens)
  if (!milestone) throw new HttpError(404, `${MILESTONE_NOT_FOUND}. ${NOTHING_CHANGED}`)
  const task = taskId ? await prisma.task.findUnique({ where: { id: taskId }, select: { milestoneId: true, projectId: true } }) : null
  if (task?.milestoneId !== milestone.id) {
    refuseJoining(milestone)
    if (task) await keepApart(milestone, [task.projectId])
  }
  return milestone.id as CheckedMilestoneId
}

/** Whether a task is asked to be operational, undefined where that isn't said: never with a milestone too. */
export function checkedOperational(operational: unknown, milestoneId: string | null | undefined): boolean | undefined {
  if (operational === undefined || operational === null) return undefined
  if (typeof operational !== 'boolean') throw new HttpError(400, `operational is true or false. ${NOTHING_CHANGED}`)
  if (operational && milestoneId) throw new HttpError(400, `A task is due for a milestone or it is operational, never both. ${NOTHING_CHANGED}`)
  return operational
}

/** Released, it takes no more tasks (RD11), and neither does one of a closed project, where nothing changes. */
function refuseJoining(m: { name: string; releasedAt: Date | null; project: { closedAt: Date | null } }): void {
  if (m.releasedAt !== null) throw new HttpError(409, `${m.name} has been released, so it takes no more tasks. Reopen it first, or choose another. ${NOTHING_CHANGED}`)
  if (m.project.closedAt !== null) throw new HttpError(409, `${m.name} is in a closed project, so it takes no more tasks. Choose another. ${NOTHING_CHANGED}`)
}

const ACROSS = {
  privateTask: `A task in Your space can't be due for a project's milestone: it would count in everyone's total. ${NOTHING_CHANGED}`,
  sharedTask: `A project's task can't be due for a milestone in Your space: the project's people would see its name. ${NOTHING_CHANGED}`,
}

/** The tasks of one person's alone, Your space's or a personal project's, are due for milestones of their own and no others, and those take no others (access.md A15). */
async function keepApart(m: { project: { personalOwnerId: string | null } }, projectIds: readonly string[], db: Pick<Prisma.TransactionClient, 'project'> = prisma): Promise<void> {
  await refuseAcross(projectIds, m.project.personalOwnerId, ACROSS, db)
}

/**
 * Asked again where a task is put on it, with the milestone held as it is until that is written: one released, or gone,
 * since `checkedMilestone` takes nothing. `projectIds`: whose tasks are put there.
 */
export async function holdToJoin(tx: Prisma.TransactionClient, milestoneId: CheckedMilestoneId, projectIds: readonly string[]): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Milestone" WHERE id = ${milestoneId} FOR SHARE`
  const milestone = await tx.milestone.findUnique({ where: { id: milestoneId }, select: JOINING })
  if (!milestone) throw new HttpError(404, `${MILESTONE_NOT_FOUND}. ${NOTHING_CHANGED}`)
  refuseJoining(milestone)
  await keepApart(milestone, projectIds, tx)
}

/**
 * A released milestone lets none go (RD11): not from the task's side either, by taking another of its own or none, whether it
 * is on it itself or by what it is under. Put somewhere else in the plan, a task still goes with its parent, so that isn't
 * asked here. Each milestone is held as it is until the change is written. `staysHere`: for a run kept to its project, which
 * is told the name of none elsewhere (access.md A12).
 */
export async function holdToLeave(tx: Prisma.TransactionClient, taskIds: readonly string[], staysHere = false): Promise<void> {
  const released = await tx.$queryRaw<{ name: string; releasedAt: Date | null; elsewhere: boolean }[]>`
    WITH RECURSIVE up AS (
      SELECT id, "parentId", "milestoneId", "operationalSince", "projectId" AS home FROM "Task" WHERE id = ANY(${[...taskIds]}::text[])
      UNION SELECT p.id, p."parentId", p."milestoneId", p."operationalSince", up.home FROM "Task" p JOIN up ON p.id = up."parentId" WHERE up."milestoneId" IS NULL AND up."operationalSince" IS NULL
    )
    SELECT m.name, m."releasedAt", NOT EXISTS (SELECT 1 FROM up WHERE up."milestoneId" = m.id AND up.home = m."projectId") AS elsewhere
    FROM "Milestone" m WHERE m.id IN (SELECT "milestoneId" FROM up) ORDER BY m.id FOR SHARE OF m`
  const first = released.find(m => m.releasedAt !== null)
  if (!first) return
  const [it, again] = staysHere && first.elsewhere ? ['Its milestone', 'it'] : [first.name, first.name]
  throw new HttpError(409, `${it} has been released, so it keeps its tasks. Reopen ${again} first. ${NOTHING_CHANGED}`)
}

/**
 * Puts these tasks on the milestone, all of them or none, each moving from the one it was on. One on it already is left
 * alone. Both milestones' Activity and each task's say who did it.
 */
/** `mover`: the person it is done by or for, whose move onto words they can't see the work of holds them (taskWords.ts). */
export async function putOnMilestone(milestoneId: CheckedMilestoneId, taskIds: readonly string[], actor: TaskActor, mover?: string): Promise<number> {
  const moved = await atOnce(() => prisma.$transaction(async (tx) => {
    const tasks = await tx.$queryRaw<{ id: string; milestoneId: string | null; projectId: string }[]>`SELECT id, "milestoneId", "projectId" FROM "Task" WHERE id = ANY(${[...taskIds]}::text[]) ORDER BY id FOR NO KEY UPDATE`
    const moving = tasks.filter(t => t.milestoneId !== milestoneId)
    await holdToJoin(tx, milestoneId, moving.map(t => t.projectId))
    await holdToLeave(tx, moving.map(t => t.id))
    await tx.task.updateMany({ where: { id: { in: moving.map(t => t.id) } }, data: { milestoneId, operationalSince: null } })
    for (const t of moving) await recordMilestoneMove(tx, t.id, t.milestoneId, milestoneId, actor)
    await heldForWordsBrought(tx, moving.map(t => t.id), mover, { parent: false, milestone: true })
    return moving
  }), `${MILESTONE_NOT_FOUND}. ${NOTHING_CHANGED}`)
  const ids = moved.map(t => t.id)
  await recordTaskActivity(ids.map(taskId => ({ taskId, kind: 'EDITED' as const, actor, detail: { fields: ['milestoneId'] } })))
  await notifyBoardsOfTasks(ids)
  await notifyMilestones(milestoneId, ...new Set(moved.map(t => t.milestoneId)))
  triggerSnapshotPush()
  return ids.length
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
