import type { PlaceNav } from '../../layouts/placeNavTypes'
import type { SlotPlace } from './slotState'
import { ROADMAP_HREF } from '../../../projects/planning/paths'
import { isAdminPath } from '../../../admin/adminPaths'

/**
 * A place with a panel, as the slot and the rail find it (P1, P2): what it is, which rail item it belongs to and which
 * pages are its. Its panel is drawn by the component `slotPanels.ts` names for its id. Kept apart from the panels, so
 * the rail reads it without loading them.
 */
export interface SlotPlaceDef {
  id: SlotPlace
  /** The rail place (`MainLink.to`) the panel belongs to: lit while it is in the slot, and focus returns to it. */
  railTo: string
  /** Its rail item opens it, by a rest, a press or the keyboard. False for an agent's menu: Agents has no panel. */
  fromRail: boolean
  /** The page belongs to this place: a deep link or a link in the main view shows its panel (R2, P4). */
  owns: (pathname: string, pageNav: PlaceNav | null) => boolean
  /** Shown only on a page it owns (an agent's menu); elsewhere the slot shows its fallback. */
  onlyOnItsPages?: boolean
  /**
   * On its own pages it is always docked, whatever the keep-open choice, and nothing else is: it is the area's only
   * menu, and no rail item floats it (Manage organisation, polish round 2 R2.1).
   */
  alwaysDocked?: boolean
}

/** The places with a list panel (places.md §4), by id and rail place. */
const LIST_PLACES: [SlotPlace, string][] = [
  ['boards', '/boards'], ['tasks', '/tasks'], ['artefacts', '/artefacts'],
  ['workspaces', '/workspaces'], ['routines', '/routines'], ['workrooms', '/workrooms'],
]

const within = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`)

/** Every place with a panel. A new place adds its entry here and its panel in `slotPanels.ts`; the slot is not edited. */
export const SLOT_PLACES: SlotPlaceDef[] = [
  { id: 'agent', railTo: '/agents', fromRail: false, onlyOnItsPages: true, owns: (_p, nav) => nav?.kind === 'agent' },
  {
    id: 'spaces', railTo: '/space', fromRail: true,
    owns: (p, nav) => nav?.kind === 'space' || nav?.kind === 'spaceGroup' || within(p, '/space') || within(p, '/spaces'),
  },
  { id: 'projects', railTo: '/projects', fromRail: true, owns: (p) => within(p, '/projects') },
  // A project's own Roadmap and a milestone's page are their project's.
  { id: 'roadmap', railTo: ROADMAP_HREF, fromRail: true, owns: (p) => p === ROADMAP_HREF },
  // The list places own their landing page only (L12): a board, task or routine opened from a project's own
  // menu is that project's, and keeps the panel the person chose.
  ...LIST_PLACES.map(([id, railTo]): SlotPlaceDef => ({ id, railTo, fromRail: true, owns: (p) => p === railTo })),
  // Manage organisation's menu: its pages only, opened by Manage on the right rail, never by a left-rail item.
  { id: 'admin', railTo: '/admin', fromRail: false, onlyOnItsPages: true, alwaysDocked: true, owns: (p) => isAdminPath(p) },
]

export const slotPlace = (place: SlotPlace | null): SlotPlaceDef | undefined =>
  place ? SLOT_PLACES.find((d) => d.id === place) : undefined

/** The place a page belongs to, if it has a panel. */
export function placeOfPage(pathname: string, pageNav: PlaceNav | null): SlotPlace | null {
  return SLOT_PLACES.find((d) => d.owns(pathname, pageNav))?.id ?? null
}

/** The panel a rail item opens; none for a place without one (Home, Chat, Agents). */
export const railPanel = (railTo: string): SlotPlaceDef | undefined => SLOT_PLACES.find((d) => d.fromRail && d.railTo === railTo)

/** Every panel a rail item stands for, to return focus to it. */
export const panelsOfRail = (railTo: string): SlotPlaceDef[] => SLOT_PLACES.filter((d) => d.railTo === railTo)
