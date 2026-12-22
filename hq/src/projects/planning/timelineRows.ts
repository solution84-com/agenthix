/**
 * What stands under one row of the roadmap over dates, read when the row is opened (roadmap.md RD19a, RD19b): a task's
 * subtasks, in any project the person sees, or the tasks of a milestone, or of none, that are in no card. Each is judged by
 * itself: one out of the person's sight is in a number and nowhere else (access.md A14).
 */
import { HttpError, prisma } from 'wasp/server'
import { requireSeesTask } from '../taskAccess'
import { milestoneAddress } from './milestoneAddress'
import { MILESTONE_NOT_FOUND } from './milestones'
import { ungroupedTopsByDate } from './nonePage'
import { planCards, type PlanCard, type Reader } from './planCards'
import { readPlanIn, readPlanOf } from './planRead'
import { isPlanned, tasksIn, type Plan, type PlanTask } from './progress'
import { chosenHere, lookOf, MILESTONE, onRoadmap, type Look } from './roadmapRead'
import { datedIn, topsOf, unseenBeside, type Dated, type RowDates } from './rowDates'
import { ungroupedOn } from './sections'
import { userOf } from './subtasks'

/** How many are read at a time. */
export const ROWS_PAGE = 200

export type TimelineRow = PlanCard & { dates: RowDates }
/** `left`: how many more there are to ask for. `unseen`: how many beneath the task are out of sight and in none of the rows. */
export type TimelineRows = { rows: TimelineRow[]; left: number; unseen: number }

/** One of `taskId`; `milestone`, by its id, or its address where the person can't see its project; or `none`, what has none. */
export type TimelineRowsArgs = { taskId?: string; milestone?: string; none?: boolean; /** The one project looked at. */ projectId?: string | null; /** Milestones from, as the roadmap has it: whose tasks under No milestone. */ from?: string[]; /** How many are shown already. */ skip?: number }

type Under = { plan: Plan; tasks: readonly PlanTask[]; /** The task they are under. */ of?: string }

async function underTask(taskId: string, look: Look, me: string): Promise<Under> {
  await requireSeesTask(taskId, me)
  const plan = await readPlanOf([taskId])
  return { plan, of: taskId, tasks: (plan.children.get(taskId) ?? []).filter(t => t.id !== taskId && isPlanned(t) && look.reader.sees.has(t.projectId)) }
}

/** Looked for only among those on the person's own roadmap, and one out of their sight by its address alone. */
async function underMilestone(named: string, look: Look): Promise<Under> {
  const { reader, only } = look
  const told = await prisma.milestone.findMany({ where: await onRoadmap(look), select: MILESTONE })
  const found = told.find(m => (reader.sees.has(m.projectId) ? m.id : milestoneAddress(m.id)) === named)
  if (!found) throw new HttpError(404, MILESTONE_NOT_FOUND)
  const plan = await readPlanIn([found.id])
  return { plan, tasks: topsOf(ungroupedOn(plan, found, tasksIn(plan, found.id).filter(isPlanned), reader.sees, only)) }
}

/** Read a page at a time, since a project may keep everything it does here. */
async function pageOfNone(look: Look, skip: number): Promise<{ plan: Plan; page: PlanTask[]; left: number }> {
  const { tasks, count } = await ungroupedTopsByDate(chosenHere(look), look.reader.sees, skip, ROWS_PAGE)
  // What is beneath them may have a milestone, or be in a project not looked at.
  const plan = await readPlanOf(tasks.map(t => t.id))
  return { plan, page: tasks.flatMap(t => plan.tasks.get(t.id) ?? []), left: Math.max(0, count - skip - tasks.length) }
}

export const getTimelineRows = async (args: TimelineRowsArgs | void, context: { user?: { id: string } | null }): Promise<TimelineRows> => {
  const me = userOf(context)
  const { taskId, milestone, none, projectId, from, skip = 0 } = args ?? {}
  if (!Number.isSafeInteger(skip) || skip < 0) throw new HttpError(400, 'skip is how many are shown already')
  const look = await lookOf({ projectId, from }, context), { reader } = look
  if (typeof taskId !== 'string' && typeof milestone !== 'string') {
    if (none !== true) throw new HttpError(400, 'Say what is opened: a task, a milestone, or none')
    const { plan, page, left } = await pageOfNone(look, skip)
    return { rows: await rowsOf(plan, page, reader, datedIn(plan, reader.sees)), left, unseen: 0 }
  }
  const { plan, tasks, of } = typeof taskId === 'string' ? await underTask(taskId, look, me) : await underMilestone(milestone!, look)
  const dated = datedIn(plan, reader.sees)
  const page = [...tasks].sort(dated.byDate).slice(skip, skip + ROWS_PAGE)
  return {
    rows: await rowsOf(plan, page, reader, dated),
    left: Math.max(0, tasks.length - skip - page.length), unseen: of === undefined ? 0 : unseenBeside(dated, of, tasks),
  }
}

async function rowsOf(plan: Plan, page: readonly PlanTask[], reader: Reader, dated: Dated): Promise<TimelineRow[]> {
  const cards = await planCards(plan, page.map(t => t.id), reader)
  return page.flatMap((t) => { const card = cards.get(t.id); return card ? [{ ...card, dates: dated.dates(t) }] : [] })
}
