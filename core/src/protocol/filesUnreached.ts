/**
 * A project's files that can't be reached: on a site of several machines, the one that keeps them doesn't answer
 * (ADR-0242), while the site and its other projects carry on. The site refuses what needs them with one of the two
 * messages here, marked so that hq tells it from any other failure on either transport, and says in its health report
 * which machines don't answer and what they keep.
 */

/** What a person reads: never which machine, which is for fleet admins. */
export const FILES_UNREACHED = "This project's files can't be reached right now: the machine that keeps them isn't answering. Other projects aren't affected."
export const FILES_CUT_OFF =
  "The machine that keeps this project's files stopped answering before it finished. The change may or may not have been made, so check before doing it again."
/** For the few seconds in which they go to another machine, and while runs are held for that. */
export const FILES_MOVING = "This project's files are being moved to another of the Site's machines. Try again in a few minutes."

/** Nothing else emits it, as for a file refusal's (`LOCATION_FILE_ERROR_MARKER`). */
const MARKER = 'files-unreached/'

export const encodeFilesUnreached = (message: string): string => `${MARKER}${message}`

/** The message, or null for any other failure. */
export function decodeFilesUnreached(wire: unknown): string | null {
  return typeof wire === 'string' && wire.startsWith(MARKER) ? wire.slice(MARKER.length) : null
}

/** A machine of the site that doesn't answer, and the projects whose files it keeps. */
export type MachineAway = {
  machine: string
  /** When it last answered (ISO). */
  since: string
  projectIds: string[]
}

/**
 * Older files of projects that nothing removes, on a site of several machines, and the machines that may have some more,
 * since they don't answer. So deleting a project, or erasing a person, can say what stays.
 */
export type OlderCopiesReport = { on: { machine: string; projectIds: string[] }[]; silent: string[] }

const MAX_MACHINES = 100
const MAX_PROJECTS = 10_000
const MAX_TEXT = 200

const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXT

/** As it came off the wire: what doesn't read is left out. */
export function parseMachinesAway(value: unknown): MachineAway[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, MAX_MACHINES).flatMap((v: unknown) => {
    const { machine, since, projectIds } = (v ?? {}) as Record<string, unknown>
    if (!text(machine) || !text(since) || Number.isNaN(Date.parse(since)) || !Array.isArray(projectIds)) return []
    return [{ machine, since, projectIds: projectIds.slice(0, MAX_PROJECTS).filter(text) }]
  })
}

/** Null when there is nothing to say. */
export function parseOlderCopiesReport(value: unknown): OlderCopiesReport | null {
  const { on, silent } = (value ?? {}) as Record<string, unknown>
  const report = {
    on: (Array.isArray(on) ? on : []).slice(0, MAX_MACHINES).flatMap((v: unknown) => {
      const { machine, projectIds } = (v ?? {}) as Record<string, unknown>
      return text(machine) && Array.isArray(projectIds) ? [{ machine, projectIds: projectIds.slice(0, MAX_PROJECTS).filter(text) }] : []
    }),
    silent: (Array.isArray(silent) ? silent : []).slice(0, MAX_MACHINES).filter(text),
  }
  return report.on.length || report.silent.length ? report : null
}
