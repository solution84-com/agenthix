/**
 * A project that is locked, on a site of several machines, while its files move from one to another (ADR-0242): nothing
 * is asked of them until it ends, and runs that need them wait. The site says so in its health report, at once.
 */

/** `since`: locked, from then on (ISO). `until`: not yet, and what is at work on it is stopped then, since its machine is to leave. */
export type ProjectLock = { project: string; why: 'move'; from: string; to: string } & ({ since: string } | { until: string })

const MAX_PROJECTS = 10_000
const MAX_TEXT = 200
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXT
const time = (v: unknown): v is string => text(v) && !Number.isNaN(Date.parse(v))

/** As it came off the wire: what doesn't read is left out. */
export function parseProjectLocks(value: unknown): ProjectLock[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, MAX_PROJECTS).flatMap((v: unknown): ProjectLock[] => {
    const { project, why, from, to, since, until } = (v ?? {}) as Record<string, unknown>
    if (!text(project) || why !== 'move' || !text(from) || !text(to)) return []
    const its = { project, why, from, to } as const
    return time(since) ? [{ ...its, since }] : time(until) ? [{ ...its, until }] : []
  })
}
