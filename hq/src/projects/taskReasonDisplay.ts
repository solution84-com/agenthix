import { prisma } from 'wasp/server'
import { displayRunStateReason } from '../agents/taskDisplayReason'
import { REWORDED_REASON, rewordedReason } from '../agents/taskExecutionReasons'
import { filesAwayOf } from '../sites/filesAway'
import { waitsOfProjects } from './projectWaits'
import { rewordersOf } from './taskWords'

interface ReasonTask {
  id: string
  projectId: string
  runState: string
  runStateReason: string | null
}

const VERSION_MISMATCH = 'VERSION_MISMATCH'

/**
 * Swaps each held task's stored reason for the one a person should read
 *. The stored reason is untouched in the database; only the copy that
 * leaves hq changes. A held task on a site hq refuses for its protocol version
 * is waiting for an upgrade, not a reconnect; one whose site can't reach the project's files waits for those, and one
 * whose site is being changed, or whose files move, for that. Only the project's site knows which, so the site is
 * looked up, and only when some task in the batch is actually held, which is rare enough that the ordinary read pays
 * nothing.
 */
export async function withDisplayReasons<T extends ReasonTask>(tasks: T[]): Promise<T[]> {
  return withRewordersNamed(await withSiteReasons(tasks))
}

/** A start held because someone changed what the task says names them, as people are named now. */
async function withRewordersNamed<T extends ReasonTask>(tasks: T[]): Promise<T[]> {
  const held = tasks.filter(t => t.runState === 'RUN_BLOCKED' && t.runStateReason === REWORDED_REASON)
  if (held.length === 0) return tasks
  const names = await rewordersOf(held.map(t => t.id))
  return tasks.map(t => (held.includes(t) && names.has(t.id) ? { ...t, runStateReason: rewordedReason(names.get(t.id)!) } : t))
}

async function withSiteReasons<T extends ReasonTask>(tasks: T[]): Promise<T[]> {
  const heldProjectIds = new Set<string>()
  for (const t of tasks) {
    // Asking the helper "what if the site were mismatched" finds held tasks
    // without restating which reason and state make a task held.
    if (displayRunStateReason(t, VERSION_MISMATCH) !== t.runStateReason) heldProjectIds.add(t.projectId)
  }
  if (heldProjectIds.size === 0) return tasks

  const projects = await prisma.project.findMany({
    where: { id: { in: [...heldProjectIds] }, executionSite: { isNot: null } },
    select: { id: true, executionSite: { select: { siteId: true, status: true, health: true } } },
  })
  const waits = await waitsOfProjects(projects.map(p => ({ id: p.id, site: p.executionSite })))
  const siteOf = new Map(projects.map(p => [p.id, { status: p.executionSite?.status, filesAway: filesAwayOf(p.executionSite, p.id) !== null, waits: waits.get(p.id) ?? null }]))

  return tasks.map((t) => {
    const site = siteOf.get(t.projectId)
    return site ? { ...t, runStateReason: displayRunStateReason(t, site.status, site.filesAway, site.waits) } : t
  })
}

export async function withDisplayReason<T extends ReasonTask>(task: T | null): Promise<T | null> {
  if (!task) return task
  const [shown] = await withDisplayReasons([task])
  return shown
}
