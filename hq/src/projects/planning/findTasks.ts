/**
 * Finding a task to put in a plan, by its name or key (tasks.md T4, T10; roadmap.md RD10b): a parent for a task, tasks to
 * put under one or on a milestone, or what a task waits on. Only what the choice allows is found, so one that would make a circle isn't offered.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { TaskPointer, TaskState, TaskTypeRef } from '@agenthix/core'
import { planProjectsFilter, requireSeesTask, requireSeesTasks, taskProjectsFilter } from '../taskAccess'
import { withWhatIsBeneath, withWhatItIsUnder } from './parent'
import { MILESTONE_NOT_FOUND, projectOfMilestone } from './milestones'
import { readPlanAbove, readPlanIn } from './planRead'
import { parentOf, parentsOf } from './pointers'
import { milestoneOf, tasksIn } from './progress'

type Ctx = { user?: { id: string } | null }

export type FoundTask = {
  id: string
  key: string
  title: string
  type: TaskTypeRef | null
  state: TaskState
  project: { id: string; key: string; name: string }
  /** Where a task to be put under another would move from. */
  parent: TaskPointer | null
  /** The name of the milestone of its own, if it has one: where a task put on another moves from. Nothing else of it is said (access.md A14). */
  milestone: { name: string } | null
  /** Whether it is operational by itself: where it moves from, as a milestone is. */
  operational: boolean
}

/** `parent`: what `taskId` may go under; `subtask`: what may go under it; `blocker`: what it may wait on; `due`: what may be put on `milestoneId`. */
export const FIND_AS = ['parent', 'subtask', 'blocker', 'due'] as const
export type FindAs = (typeof FIND_AS)[number]

/** `taskId`: the task it is for; absent while that task is still being made, when `projectId` is the project it will be in. `text`: part of a title, or a key. */
export type FindTasksArgs = { as: FindAs; taskId?: string | null; projectId?: string | null; milestoneId?: string | null; text?: string }

const FOUND_MAX = 20
const TEXT_MAX = 200
const KEY = /^([A-Za-z]{2,6})-(\d{0,9})$/

/** A key, whole or as far as it is typed; else words in the title. */
function matches(text: string): Prisma.TaskWhereInput {
  const inTitle: Prisma.TaskWhereInput = { title: { contains: text, mode: 'insensitive' } }
  const key = KEY.exec(text)
  if (key) return { OR: [inTitle, { project: { key: key[1]!.toUpperCase() }, ...(key[2] ? { number: Number(key[2]) } : {}) }] }
  return /^\d{1,9}$/.test(text) ? { OR: [inTitle, { number: Number(text) }] } : inTitle
}

/** The projects on the same side as the one it is for: the person's own private ones, or those others read, since the two stay apart (access.md A15). Any, where what it is for isn't known. */
async function sameSide(me: string, taskId: string | null | undefined, projectId: string | null | undefined): Promise<Prisma.ProjectWhereInput> {
  const id = taskId ? (await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true } }))?.projectId : projectId
  return id ? { personalOwnerId: (await prisma.project.count({ where: { id, personalOwnerId: me } })) > 0 ? me : null } : {}
}

/** What is on the milestone already, by itself or by what it is under. */
async function notOn(milestoneId: string): Promise<Prisma.TaskWhereInput> {
  return { id: { notIn: tasksIn(await readPlanIn([milestoneId]), milestoneId).map(t => t.id) } }
}

async function notOffered(as: Exclude<FindAs, 'due'>, taskId: string): Promise<Prisma.TaskWhereInput> {
  if (as === 'parent') return { id: { notIn: [...await withWhatIsBeneath(taskId)] } }
  if (as === 'subtask') return { id: { notIn: [...await withWhatItIsUnder(taskId)] }, OR: [{ parentId: null }, { parentId: { not: taskId } }] }
  return { id: { not: taskId }, blocks: { none: { taskId } } }
}

/**
 * Over every project whose tasks the person can open, but closed ones for a parent, which take nothing new; or, for a
 * subtask or what is put on a milestone, those they plan in, since either changes the task; for a milestone, none a released one keeps
 * (RD11). The person's own private tasks and those others read aren't found for each other, but as blockers (access.md A15). The one whose key is typed comes first, then the latest changed.
 */
export const findTasks = async ({ as, taskId, projectId, milestoneId, text }: FindTasksArgs, context: Ctx): Promise<FoundTask[]> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const me = context.user.id
  if (!FIND_AS.includes(as)) throw new HttpError(400, `as must be one of ${FIND_AS.join(', ')}`)
  if (text !== undefined && typeof text !== 'string') throw new HttpError(400, 'text must be words')
  if ([taskId, projectId, milestoneId].some(id => id !== undefined && id !== null && typeof id !== 'string')) throw new HttpError(400, 'taskId, projectId and milestoneId must be ids')
  const dueProject = as === 'due' ? await projectOfMilestone(milestoneId ?? '') : null
  if (dueProject !== null) await requireSeesTasks(dueProject, me, MILESTONE_NOT_FOUND)
  else if (taskId) await requireSeesTask(taskId, me)
  else if (as !== 'parent') throw new HttpError(400, 'Name the task it is for')
  const side = as === 'blocker' ? {} : await (dueProject !== null ? sameSide(me, null, dueProject) : sameSide(me, taskId, projectId))
  const words = (text ?? '').trim().slice(0, TEXT_MAX)
  const where: Prisma.TaskWhereInput = {
    AND: [
      { archived: false, project: { AND: [as === 'due' || as === 'subtask' ? planProjectsFilter(me) : taskProjectsFilter(me), as === 'parent' ? { closedAt: null } : {}, side] } },
      words ? matches(words) : {}, as === 'due' ? { AND: [await notOn(milestoneId!), { OR: [{ milestoneId: null }, { milestone: { releasedAt: null } }] }] } : taskId ? await notOffered(as, taskId) : {},
    ],
  }
  const select = {
    id: true, number: true, title: true, state: true, parentId: true, operationalSince: true, milestone: { select: { name: true } },
    type: { select: { id: true, name: true, icon: true, kind: true } }, project: { select: { id: true, key: true, name: true } },
  } satisfies Prisma.TaskSelect
  const key = KEY.exec(words)
  const named = key?.[2]
    ? await prisma.task.findMany({ where: { AND: [where, { number: Number(key[2]), project: { key: key[1]!.toUpperCase() } }] }, select }) : []
  const others = await prisma.task.findMany({
    where: { AND: [where, { id: { notIn: named.map(t => t.id) } }] }, select, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: FOUND_MAX - named.length,
  })
  const all = [...named, ...others], above = as === 'due' ? await readPlanAbove(all.map(t => t.id)) : null
  const found = above ? all.filter(t => !milestoneOf(above, t.id)?.milestone.releasedAt) : all
  const parents = await parentsOf(found, me)
  return found.map(t => ({
    id: t.id, key: `${t.project.key}-${t.number}`, title: t.title, type: t.type, state: t.state, project: t.project, parent: parentOf(t, parents), milestone: t.milestone && { name: t.milestone.name }, operational: t.operationalSince !== null,
  }))
}
