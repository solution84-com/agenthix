import type { PlaceNav, PlaceNavSection } from '../../layouts/placeNavTypes'

/** A space's sections, as the server's view of it names them (spaces spec S16). */
export type SpaceSectionId = 'overview' | 'projects' | 'people' | 'settings'

/** A space as the shell needs it to say where it is: a person space is always the viewer's own, at `/space`. */
export type SpaceAddressRef = { kind: 'TEAM' | 'PERSON'; key: string }

/** All spaces, the switcher's foot. */
export const ALL_SPACES_HREF = '/spaces'
/** Your space's own address, which stays what it was (spaces spec S2). */
export const YOUR_SPACE_HREF = '/space'
/** What Your space is called wherever it is named: its own key and name are never shown. */
export const YOUR_SPACE_NAME = 'Your space'

const SECTION_LABELS: Record<SpaceSectionId, string> = {
  overview: 'Overview',
  projects: 'Projects',
  people: 'People',
  settings: 'Settings',
}

/** A space section's name, for a section id the shell knows; undefined otherwise. */
export function spaceSectionLabel(id: string): string | undefined {
  return id in SECTION_LABELS ? SECTION_LABELS[id as SpaceSectionId] : undefined
}

/**
 * A space's address on a section: `/spaces/<key>/<section>`, Overview the space's own. Your space's key is never shown:
 * its Overview and Settings are today's Your space at `/space` (Settings its `?tool=settings`), its Projects
 * `/space/projects`.
 */
export function spaceHref(space: SpaceAddressRef, section: string = 'overview'): string {
  if (space.kind === 'PERSON') {
    if (section === 'overview') return YOUR_SPACE_HREF
    return section === 'settings' ? `${YOUR_SPACE_HREF}?tool=settings` : `${YOUR_SPACE_HREF}/${encodeURIComponent(section)}`
  }
  const home = `/spaces/${encodeURIComponent(space.key)}`
  return section === 'overview' ? home : `${home}/${encodeURIComponent(section)}`
}

/**
 * What Your space's mark is drawn from, wherever it is drawn: one seed for everyone, so it is one colour in the switcher,
 * its menu, Find a project and the Personal place alike. The dock's rows use the same.
 */
export const YOUR_SPACE_MARK = 'space'

/** The seed of a space's mark: its id, or Your space's one seed. */
export const spaceMarkId = (space: { kind: 'TEAM' | 'PERSON'; id: string }): string =>
  space.kind === 'PERSON' ? YOUR_SPACE_MARK : space.id

/** The name a space is shown by: Your space for the person's own. */
export const spaceName = (space: { kind: 'TEAM' | 'PERSON'; name: string }): string =>
  space.kind === 'PERSON' ? YOUR_SPACE_NAME : space.name

/**
 * The space and section an address is in: `/spaces/<key>[/<section>]` (a team space, by key) or `/space/<section>`
 * (Your space, `key` null). `/space` itself is null: today it is Your space's Personal place, which draws its own
 * menu. All spaces (`/spaces`) is a list, not a space.
 */
export function spaceAddressOf(pathname: string): { key: string | null; section: string } | null {
  const team = /^\/spaces\/([^/]+)(?:\/([^/]+))?\/?$/.exec(pathname)
  if (team) return { key: decodeURIComponent(team[1]), section: team[2] ? decodeURIComponent(team[2]) : 'overview' }
  const own = /^\/space\/([^/]+)\/?$/.exec(pathname)
  if (own) return { key: null, section: decodeURIComponent(own[1]) }
  return null
}

/** The view of a space the shell draws a menu from: the server decides its sections, never the client. */
export type SpaceNavView = SpaceAddressRef & { id: string; name: string; sections: string[] }

/**
 * A space as the shell draws it: its menu holds exactly the sections the server's view sends (N5), each at its
 * address, in the order sent. A section the shell has no name for is left out rather than guessed at.
 */
export function spaceNavOf(view: SpaceNavView, current: string): PlaceNav {
  const sections: PlaceNavSection[] = view.sections
    .filter((s): s is SpaceSectionId => s in SECTION_LABELS)
    .map((s) => ({ id: s, label: SECTION_LABELS[s], href: spaceHref(view, s), group: null }))
  return {
    kind: 'spaceGroup',
    id: view.id,
    name: spaceName(view),
    homePath: spaceHref(view),
    avatarUrl: null,
    sections,
    current,
  }
}
