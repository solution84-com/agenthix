/**
 * A closed project (spaces spec S18): kept whole and read-only for everyone, its admins included, until one of them
 * reopens it. The cap itself is in `membership.ts` (`projectStanding` and the admin checks), so every check built on
 * them honours it; this module holds the fact and the words, for the paths that ask the project directly — the
 * scheduler, run dispatch, and the few writes that read member rows of their own.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'

export const CLOSED_REFUSAL = 'This project is closed: everything in it is kept and read-only until one of its admins reopens it.'

/** Why the scheduler's own switch-off of a routine happened, shown on it while it is off. */
export const ROUTINE_CLOSED_REASON =
  'its project was closed; once the project is reopened, anyone who works in it can switch it back on'

/** No run starts in a closed project: what dispatch refuses with. */
export const NOTHING_STARTS_WHEN_CLOSED = `${CLOSED_REFUSAL} Nothing starts in it.`

/** A Prisma filter on a project: only one that is open. */
export const OPEN_PROJECT = { closedAt: null } as const

export async function isProjectClosed(projectId: string, db: Prisma.TransactionClient = prisma): Promise<boolean> {
  const project = await db.project.findUnique({ where: { id: projectId }, select: { closedAt: true } })
  return project?.closedAt != null
}

/** Refuses `what` in a closed project, changing nothing. */
export async function refuseWhenClosed(projectId: string, what: string): Promise<void> {
  if (await isProjectClosed(projectId)) throw new HttpError(403, `${what} is refused. ${CLOSED_REFUSAL} Nothing was changed.`)
}

/** Refuses a run whose place is a closed project; a person's own space is never closed. */
export async function refuseRunInClosedProject(boundary: { type: string; id: string } | null): Promise<void> {
  if (boundary?.type === 'project' && (await isProjectClosed(boundary.id))) throw new HttpError(409, NOTHING_STARTS_WHEN_CLOSED)
}
