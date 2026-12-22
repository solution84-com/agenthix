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

/** How many spaces Recent shows. */
export const RECENT_SHOWN = 3

/**
 * The switcher's groups (N6). Pinned: Your space, always first and never a pin, then the team spaces the person pinned,
 * in their pins' order. Recent: of the team spaces HQ lists as opened (`getPanelList`), most recent first, the first
 * three that are not pinned. `recentIds` is null until HQ's record is read; Your spaces then waits. When both hold no
 * team space, Your spaces: the team spaces the person is in. When Recent could not be read (`recentFailed`), Your spaces
 * too, less those pinned, so switching still works. Each holds only what the server lists to the person, so a pin or a
 * space opened that they can no longer see stays kept and unshown.
 */
export function switcherGroups(
  spaces: SpaceChoice[],
  pinnedIds: readonly string[],
  recentIds: readonly string[] | null,
  recentFailed = false,
): { pinned: SpaceChoice[]; recent: SpaceChoice[]; yours: SpaceChoice[] } {
  const teams = new Map(spaces.filter((s) => s.kind === 'TEAM').map((s) => [s.id, s]))
  const pinnedTeams = pinnedIds.flatMap((id) => teams.get(id) ?? [])
  const pinned = new Set(pinnedTeams.map((s) => s.id))
  const recent = (recentIds ?? []).flatMap((id) => (pinned.has(id) ? [] : teams.get(id) ?? [])).slice(0, RECENT_SHOWN)
  // Before anything is pinned or opened, the team spaces the person is in or has a project in, A–Z, so a new person can reach theirs (S9).
  const yours = !recentFailed && (recentIds === null || pinnedTeams.length || recent.length) ? []
    : [...teams.values()].filter((s) => !pinned.has(s.id)).filter((s) => s.myRole !== null || (s.myProjectCount ?? 0) > 0).sort((a, b) => a.name.localeCompare(b.name))
  return { pinned: [...spaces.filter((s) => s.kind === 'PERSON'), ...pinnedTeams], recent, yours }
}

/** The switcher's search: every space the person can see whose name holds the words, in one list A–Z. */
export function findSpaces(spaces: SpaceChoice[], search: string): SpaceChoice[] {
  const words = search.trim().toLowerCase()
  return spaces
    .filter((s) => spaceName(s).toLowerCase().includes(words))
    .sort((a, b) => spaceName(a).localeCompare(spaceName(b)))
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
 * Kept when the person opens a space; Your space is kept by its address alone, which never changes. (Recent is HQ's
 * record, kept by `recordOpen`, not here.)
 */
export function rememberLastSpace(space: { id: string; kind: 'TEAM' | 'PERSON'; key: string } | 'yours'): void {
  const team = space !== 'yours' && space.kind === 'TEAM'
  const last: LastSpace = team ? { id: space.id, href: spaceHref(space) } : { id: '', href: YOUR_SPACE_HREF }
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
