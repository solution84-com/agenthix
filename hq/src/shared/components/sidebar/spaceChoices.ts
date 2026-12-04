import { ALL_SPACES_HREF, YOUR_SPACE_HREF, spaceHref, spaceName } from './spaceNav'

/** A space as the switcher and the rail read it from `getSpaces`. */
export type SpaceChoice = {
  id: string
  key: string
  name: string
  kind: 'TEAM' | 'PERSON'
  /** The viewer's role in it; null when they are not a member. */
  myRole: string | null
  /** How many of its projects the viewer is in; absent when none can be (the landing page's view). */
  myProjectCount?: number
}

/** From this many spaces the switcher has a search field. */
export const SWITCHER_SEARCH_FROM = 8

/** How many spaces Recent shows. */
export const RECENT_SHOWN = 3
/** How many spaces opened the browser keeps, most recent first: enough that pinning a few still leaves Recent full. */
const RECENT_KEPT = 20

/**
 * The switcher's two groups (N6). Pinned: Your space, always first and never a pin, then the team spaces the person
 * pinned, in their pins' order. Recent: of the team spaces most recently opened, most recent first, the first three
 * that are not pinned. Each holds only what the server lists to the person, so a pin or a space opened that they can
 * no longer see stays kept and unshown.
 */
export function switcherGroups(
  spaces: SpaceChoice[],
  pinnedIds: readonly string[],
  recentIds: readonly string[],
): { pinned: SpaceChoice[]; recent: SpaceChoice[] } {
  const teams = new Map(spaces.filter((s) => s.kind === 'TEAM').map((s) => [s.id, s]))
  const pinnedTeams = pinnedIds.flatMap((id) => teams.get(id) ?? [])
  const pinned = new Set(pinnedTeams.map((s) => s.id))
  return {
    pinned: [...spaces.filter((s) => s.kind === 'PERSON'), ...pinnedTeams],
    recent: recentIds.flatMap((id) => (pinned.has(id) ? [] : teams.get(id) ?? [])).slice(0, RECENT_SHOWN),
  }
}

/** The switcher's search: every space the person can see whose name holds the words, in one list A–Z. */
export function findSpaces(spaces: SpaceChoice[], search: string): SpaceChoice[] {
  const words = search.trim().toLowerCase()
  return spaces
    .filter((s) => spaceName(s).toLowerCase().includes(words))
    .sort((a, b) => spaceName(a).localeCompare(spaceName(b)))
}

const RECENT_SPACES_KEY = 'recentSpaces'

/** The ids of the team spaces opened in this browser, most recent first. */
export function readRecentSpaces(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SPACES_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function rememberRecentSpace(id: string): void {
  const recent = [id, ...readRecentSpaces().filter((r) => r !== id)].slice(0, RECENT_KEPT)
  try {
    localStorage.setItem(RECENT_SPACES_KEY, JSON.stringify(recent))
  } catch { /* storage unavailable: Recent stays as it was */ }
}

const LAST_SPACE_KEY = 'lastSpace'

/** The space the person was last in, kept in the browser: its id (which never changes) and its address then. */
export type LastSpace = { id: string; href: string }

export function readLastSpace(): LastSpace | null {
  try {
    const raw = localStorage.getItem(LAST_SPACE_KEY)
    const parsed = raw ? (JSON.parse(raw) as Partial<LastSpace>) : null
    return parsed && typeof parsed.id === 'string' && typeof parsed.href === 'string' ? { id: parsed.id, href: parsed.href } : null
  } catch {
    return null
  }
}

/**
 * Kept when the person opens a space; Your space is kept by its address alone, which never changes. A team space is
 * also put first in Recent.
 */
export function rememberLastSpace(space: { id: string; kind: 'TEAM' | 'PERSON'; key: string } | 'yours'): void {
  const team = space !== 'yours' && space.kind === 'TEAM'
  const last: LastSpace = team ? { id: space.id, href: spaceHref(space) } : { id: '', href: YOUR_SPACE_HREF }
  if (team) rememberRecentSpace(space.id)
  try {
    localStorage.setItem(LAST_SPACE_KEY, JSON.stringify(last))
  } catch { /* storage unavailable: the rail opens Your space */ }
}

/**
 * Where the rail's Spaces opens (N3): the space last opened, at its Overview, if the server still lists it to the
 * person (by id, so a changed key is followed); otherwise Your space.
 */
export function lastSpaceHref(last: LastSpace | null, spaces: SpaceChoice[]): string {
  const space = last ? spaces.find((s) => s.id === last.id) : undefined
  return space ? spaceHref(space) : YOUR_SPACE_HREF
}

export { ALL_SPACES_HREF }
