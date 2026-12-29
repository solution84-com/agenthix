/** What a site's figures say of hourly backups that keep failing: no project's name and no file, which stay in the site. */
import type { FleetHost } from '../dashboard/types'

/** A backup is due every hour and one that failed is tried again every ten minutes, so by then more than one try has failed. */
const KEEPS_FAILING_MS = 2 * 60 * 60_000

const failed = (h: FleetHost) => (h.figures?.backups.hourly?.machines ?? []).flatMap(({ at, problem }) => (problem ? [{ at, problem }] : []))

export const someNotBackedUp = (h: FleetHost): boolean => failed(h).length > 0

/** `at`: when everything on that machine last had a backup; null when it never did. */
export const keepsFailing = (h: FleetHost, now: Date): { at: string | null; problem: string } | null =>
  failed(h).find(m => !m.at || now.getTime() - Date.parse(m.at) >= KEEPS_FAILING_MS) ?? null
