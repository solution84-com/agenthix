import { movedOrder } from '../../../pins/pinOrder'
import type { PlaceNav } from '../../layouts/placeNavTypes'

/** A project as Find a project and the Projects list read it from `getProjects`. */
export interface ProjectChoice {
  id: string
  key: string
  name: string
  isMember: boolean
  /** Your space's own project: never pinned or recent. */
  personalSpace?: boolean
  /** A closed one is marked, and comes last in Your projects (M9). */
  closedAt?: string | Date | null
}

export interface PinRef {
  /** The pin's own id; only reordering needs it. */
  id?: string
  kind: string
  itemId: string
}

/** The ids of the person's pinned projects, in the order they set. */
export function pinnedProjectIds(pins: PinRef[]): string[] {
  return pins.filter((p) => p.kind === 'PROJECT').map((p) => p.itemId)
}

/** Rows split into the pinned ones, in the pins' order, and the rest, in the order given. */
export function splitPinned<T extends { id: string }>(rows: T[], pinnedIds: string[]): { pinned: T[]; rest: T[] } {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const pinned = pinnedIds.map((id) => byId.get(id)).filter((r): r is T => !!r)
  const held = new Set(pinned.map((r) => r.id))
  return { pinned, rest: rows.filter((r) => !held.has(r.id)) }
}

/** How many projects Recent shows, as the space switcher's Recent. */
export const RECENT_PROJECTS_SHOWN = 3

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
const closedLast = (a: ProjectChoice, b: ProjectChoice) => Number(!!a.closedAt) - Number(!!b.closedAt)

/**
 * What a project switcher lists (Find a project, and the Projects panel before any project), as the space switcher
 * does. Pinned: the projects pinned, in their pins' order. Recent: of the projects HQ lists as opened (`getPanelList`; null until read), most
 * recent first, the first three not pinned. When both are empty, Your projects: the ones the person is in, A–Z, a closed
 * one last, so a new person can reach theirs; and, less those pinned, when Recent could not be read (`recentFailed`). Each holds only what the server lists to the person (R3), so a pin or a
 * project opened that they can no longer see stays unshown. Your space's own project is never pinned or recent.
 */
export function projectGroups<P extends ProjectChoice>(
  projects: P[],
  pins: PinRef[],
  recentIds: readonly string[] | null,
  recentFailed = false,
): { pinned: P[]; recent: P[]; yours: P[] } {
  const listed = new Map(projects.filter((p) => !p.personalSpace).map((p) => [p.id, p]))
  const pinned = pinnedProjectIds(pins).flatMap((id) => listed.get(id) ?? [])
  const held = new Set(pinned.map((p) => p.id))
  const recent = (recentIds ?? []).flatMap((id) => (held.has(id) ? [] : listed.get(id) ?? [])).slice(0, RECENT_PROJECTS_SHOWN)
  const yours = !recentFailed && (recentIds === null || pinned.length || recent.length) ? [] : projects.filter((p) => p.isMember && !held.has(p.id)).sort(byName).sort(closedLast)
  return { pinned, recent, yours }
}

/** The search: every project given whose name holds the words, in one list A–Z. */
export function findProjects<P extends ProjectChoice>(projects: P[], search: string): P[] {
  const words = search.trim().toLowerCase()
  return projects.filter((p) => p.name.toLowerCase().includes(words)).sort(byName)
}

/** A project's address on the same section as the one shown, so switching keeps the person's place. */
export function projectAt(key: string, section: string | null): string {
  return `/projects/${key}${section && section !== 'overview' ? `?tool=${encodeURIComponent(section)}` : ''}`
}

/**
 * Every pin's id in the new order once a pinned project moves one place earlier (-1) or later (1) among the pinned
 * projects; the other pins keep their places. Null when it cannot move that way.
 */
export function movedProjectPin(pins: PinRef[], projectId: string, step: -1 | 1): string[] | null {
  const projects = pins.filter((p) => p.kind === 'PROJECT')
  const at = projects.findIndex((p) => p.itemId === projectId)
  const moved = projects[at]?.id
  const target = projects[at + step]?.id
  if (at === -1 || !moved || !target) return null
  const ids = pins.map((p) => p.id).filter((id): id is string => !!id)
  return movedOrder(ids, moved, target)
}

/**
 * A project or your space switches project from its name; an agent's page is not a project, so its name only opens it,
 * and a space's name switches space instead.
 */
export const switchesProject = (nav: Pick<PlaceNav, 'kind'>) => nav.kind === 'project' || nav.kind === 'space'
