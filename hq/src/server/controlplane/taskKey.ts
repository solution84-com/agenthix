/**
 * A task named by its key (WAL-2, any case) or its id: the one place either becomes the id every check uses. A key is
 * looked for only in the projects whose tasks the person sees: one they can't answers exactly as a key that
 * names no task (spaces spec S13), so neither a key nor an id tells them a private project's task exists.
 */
import { prisma } from 'wasp/server'
import { taskProjectsFilter } from '../../projects/taskAccess'
import { ControlPlaneError, type CallerContext } from './types'
import { actingPerson } from './runPerson'

const TASK_KEY = /^([A-Za-z0-9]+)-(\d+)$/

export const noTask = (given: string) => ({ refusal: `There is no task with the key or id "${given}"; list_tasks shows each task's key` })

/**
 * The task's id, from its id or its key as the caller passed it, or why the words name no task. `personId` is who
 * the key is read for; with no one, a key names no task.
 */
export async function taskIdFor(words: string, personId: string | null): Promise<{ taskId: string } | { refusal: string }> {
  const given = words.trim()
  // By its id as by its key: one they can't see is no task to them. With nobody to ask for, its use is refused later.
  const byId = await prisma.task.findFirst({ where: { id: given, ...(personId ? { project: taskProjectsFilter(personId) } : {}) }, select: { id: true } })
  if (byId) return { taskId: byId.id }
  const match = TASK_KEY.exec(given)
  if (match && personId) {
    const task = await prisma.task.findFirst({
      where: { number: Number(match[2]), project: { AND: [{ key: match[1]!.toUpperCase() }, taskProjectsFilter(personId)] } },
      select: { id: true },
    })
    if (task) return { taskId: task.id }
  }
  return noTask(given)
}

/** A task of this one project named by its key or its id, or null: for a caller already confined to the project. */
export async function taskIdInProject(words: string, projectId: string): Promise<string | null> {
  const given = words.trim()
  const match = TASK_KEY.exec(given)
  const task = await prisma.task.findFirst({
    where: match ? { projectId, number: Number(match[2]), project: { key: match[1]!.toUpperCase() } } : { projectId, id: given },
    select: { id: true },
  })
  return task?.id ?? null
}

/** Who a call's task keys are read for: its acting person, or no one when it acts for nobody. */
export async function keyReaderOf(ctx: CallerContext): Promise<string | null> {
  try {
    return (await actingPerson(ctx, 'Reading a task key')).userId
  } catch (err) {
    if (err instanceof ControlPlaneError) return null
    throw err
  }
}

/** The arguments with a `taskId` given as a key replaced by the task's id; any other arguments pass as they came. */
export async function withTaskId<T>(args: T, personId: string | null): Promise<T> {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return args
  const given = (args as { taskId?: unknown }).taskId
  if (typeof given !== 'string') return args
  const found = await taskIdFor(given, personId)
  if ('refusal' in found) throw new ControlPlaneError('not_found', found.refusal)
  return { ...args, taskId: found.taskId }
}

/** `withTaskId` for an operation's call, read for its acting person; the person is looked up only when a task is named. */
export async function withCallersTaskId<T>(args: T, ctx: CallerContext): Promise<T> {
  if (args === null || typeof args !== 'object' || typeof (args as { taskId?: unknown }).taskId !== 'string') return args
  return withTaskId(args, await keyReaderOf(ctx))
}
