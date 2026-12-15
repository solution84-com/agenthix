/**
 * Finding a task to put in a plan, by its name or key (tasks.md T4, T10): a parent for a task, tasks to put under one,
 * or what a task waits on. Only what the choice allows is found, so one that would make a circle isn't offered.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { TaskPointer, TaskState, TaskTypeRef } from '@agenthix/core'
import { planProjectsFilter, requireSeesTask, taskProjectsFilter } from '../taskAccess'
import { withWhatIsBeneath, withWhatItIsUnder } from './parent'
import { parentOf, parentsOf } from './pointers'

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
}

/** `parent`: what `taskId` may go under; `subtask`: what may go under it; `blocker`: what it may wait on. */
export const FIND_AS = ['parent', 'subtask', 'blocker'] as const
export type FindAs = (typeof FIND_AS)[number]

/** `taskId`: the task it is for; absent while that task is still being made. `text`: part of a title, or a key. */
export type FindTasksArgs = { as: FindAs; taskId?: string | null; text?: string }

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

async function notOffered(as: FindAs, taskId: string): Promise<Prisma.TaskWhereInput> {
  if (as === 'parent') return { id: { notIn: [...await withWhatIsBeneath(taskId)] } }
  if (as === 'subtask') return { id: { notIn: [...await withWhatItIsUnder(taskId)] }, OR: [{ parentId: null }, { parentId: { not: taskId } }] }
  return { id: { not: taskId }, blocks: { none: { taskId } } }
}

/**
 * Over every project whose tasks the person can open, but closed ones for a parent, which take nothing new; or, for a
 * subtask, those they plan in, since putting a task under another changes it. The one whose key is typed comes first, then the latest changed.
 */
export const findTasks = async ({ as, taskId, text }: FindTasksArgs, context: Ctx): Promise<FoundTask[]> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const me = context.user.id
  if (!FIND_AS.includes(as)) throw new HttpError(400, `as must be one of ${FIND_AS.join(', ')}`)
  if (text !== undefined && typeof text !== 'string') throw new HttpError(400, 'text must be words')
  if (taskId) await requireSeesTask(taskId, me)
  else if (as !== 'parent') throw new HttpError(400, 'Name the task it is for')
  const words = (text ?? '').trim().slice(0, TEXT_MAX)
  const where: Prisma.TaskWhereInput = {
    AND: [
      { archived: false, project: as === 'subtask' ? planProjectsFilter(me) : as === 'parent' ? { AND: [{ closedAt: null }, taskProjectsFilter(me)] } : taskProjectsFilter(me) },
      words ? matches(words) : {}, taskId ? await notOffered(as, taskId) : {},
    ],
  }
  const select = {
    id: true, number: true, title: true, state: true, parentId: true,
    type: { select: { id: true, name: true, icon: true, kind: true } }, project: { select: { id: true, key: true, name: true } },
  } satisfies Prisma.TaskSelect
  const key = KEY.exec(words)
  const named = key?.[2]
    ? await prisma.task.findMany({ where: { AND: [where, { number: Number(key[2]), project: { key: key[1]!.toUpperCase() } }] }, select }) : []
  const others = await prisma.task.findMany({
    where: { AND: [where, { id: { notIn: named.map(t => t.id) } }] }, select, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: FOUND_MAX - named.length,
  })
  const found = [...named, ...others]
  const parents = await parentsOf(found, me)
  return found.map(t => ({
    id: t.id, key: `${t.project.key}-${t.number}`, title: t.title, type: t.type, state: t.state, project: t.project, parent: parentOf(t, parents),
  }))
}
