/**
 * Spaces as a client reads them (adr-0229): a space groups projects, a department's, a product line's or a person's,
 * and owns nothing a project owns. Who may read or act in a project is still decided by the project alone, so nothing
 * here grants anything inside one. Since client protocol 1.10.
 */
import { parseProtocolVersion } from '../protocol/connection.js'
import type { PersonSummaryView, ProjectAccessLevel } from './projects.js'

/** A team space, made by an org admin; or a person's own space ("Your space"), made with their account. */
export type SpaceKind = 'TEAM' | 'PERSON'

/** A person's role in a team space. It counts in no project. */
export type SpaceRole = 'ADMIN' | 'MEMBER'

/** A space as it is named wherever it appears: a project's breadcrumb, a list of spaces. */
export type SpaceRef = {
  id: string
  name: string
  /** Used in its address (`/spaces/finance`); a person space's is never shown. */
  key: string
  kind: SpaceKind
}

/**
 * How a viewer stands towards a space, which decides what its view shows:
 * - `member`: in the space (its people, its projects open to the space or the organisation, and private ones they are in);
 * - `throughProject`: in one of its projects but not the space (only their own projects there, and those open to the
 *   organisation);
 * - `neither`: its landing page (name, description, admins, and its projects open to the organisation);
 * - `orgAdmin`: an org admin who is not a member (its facts, settings, and that each of its projects exists).
 * A client that meets a value it does not know shows the `neither` view.
 */
export type SpaceStanding = 'member' | 'throughProject' | 'neither' | 'orgAdmin'

/** One viewer's view of a space, built for them by hq: never more than their standing lets them see. */
export type SpaceView = SpaceRef & {
  description: string | null
  standing: SpaceStanding
  /** The viewer's role in it; null when they are not a member. */
  myRole: SpaceRole | null
  /** Its admins: whom to ask to join it. */
  admins: PersonSummaryView[]
}

/** The client protocol version that first carries `SPACE`, open to the space. */
export const SPACE_ACCESS_SINCE = '1.10'

const KNOWN_ACCESS_LEVELS: readonly string[] = ['OPEN', 'PRIVATE', 'SPACE'] satisfies readonly ProjectAccessLevel[]

/**
 * An access level as a client reads it: a value it does not know is private, never open, so a later level can only
 * ever show a project as more closed than it is.
 */
export function readProjectAccessLevel(value: unknown, known: readonly string[] = KNOWN_ACCESS_LEVELS): ProjectAccessLevel {
  return typeof value === 'string' && known.includes(value) ? (value as ProjectAccessLevel) : 'PRIVATE'
}

/**
 * The access level hq sends a client that stated `clientVersion`: `SPACE` reads as `PRIVATE` to a client on a version
 * before 1.10, which does not know it. A client that states no version (hq's own pages, a browser) is given it as it is.
 */
export function accessLevelForClient(level: ProjectAccessLevel, clientVersion: string | null | undefined): ProjectAccessLevel {
  if (level !== 'SPACE') return level
  return clientKnowsSpaceAccess(clientVersion) ? level : 'PRIVATE'
}

/** Whether a client that stated `clientVersion` knows `SPACE`. One that states none is hq's own, and does. */
export function clientKnowsSpaceAccess(clientVersion: string | null | undefined): boolean {
  if (clientVersion == null || clientVersion.trim() === '') return true
  const stated = parseProtocolVersion(clientVersion.trim())
  const since = parseProtocolVersion(SPACE_ACCESS_SINCE)!
  if (!stated) return false
  return stated.major > since.major || (stated.major === since.major && stated.minor >= since.minor)
}
