/**
 * A project named by its key (WAL, any case) or its id, as the people who use the tools know it. A key is looked for
 * only among the projects the person can see: one they can't answers exactly as a key that names no project (spaces
 * spec S13), so a key never tells them a private project exists.
 */
import { prisma } from 'wasp/server'
import { visibleProjectsFilter } from '../../projects/membership'
import type { CallerContext } from './types'
import { keyReaderOf } from './taskKey'

const PROJECT_KEY = /^[A-Za-z0-9]+$/

/**
 * The arguments with a `projectId` given as a key replaced by the project's id, when `personId` can see that
 * project. An id, and words that name no project they can see, pass as they came: the operation says what it does
 * with them. With no one, a key names no project.
 */
export async function withProjectId<T>(args: T, personId: string | null): Promise<T> {
  const words = keyGiven(args)
  if (words === null) return args
  if (await prisma.project.findUnique({ where: { id: words }, select: { id: true } })) return args
  if (!personId) return args
  const project = await prisma.project.findFirst({
    where: { AND: [{ key: words.toUpperCase() }, visibleProjectsFilter(personId)] },
    select: { id: true },
  })
  return project ? { ...args, projectId: project.id } : args
}

/** `withProjectId` for an operation's call, read for its acting person; the person is looked up only when a key is given. */
export async function withCallersProjectId<T>(args: T, ctx: CallerContext): Promise<T> {
  if (keyGiven(args) === null) return args
  return withProjectId(args, await keyReaderOf(ctx))
}

function keyGiven(args: unknown): string | null {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return null
  const given = (args as { projectId?: unknown }).projectId
  if (typeof given !== 'string') return null
  const words = given.trim()
  return PROJECT_KEY.test(words) ? words : null
}
