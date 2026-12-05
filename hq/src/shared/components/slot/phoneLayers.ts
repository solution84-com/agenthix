import { railPanel } from './slotPlaces'
import type { SlotPlace } from './slotState'

/** The phone drawer's own layer for Agents (L17a): Agents has no panel on a computer, an agent's menu aside. */
export const AGENTS_LAYER = 'agents'

/** The second layer a drawer row opens (L14): the rail place's panel, or Agents' list; none for Home and Chat. */
export function phoneLayerOf(railTo: string): string | null {
  return railPanel(railTo)?.id ?? (railTo === '/agents' ? AGENTS_LAYER : null)
}

/** The drawer's layer a page's place is shown in: an agent's menu is in the Agents layer. */
export function phoneLayerOfPlace(place: SlotPlace | null): string | null {
  return place === 'agent' ? AGENTS_LAYER : place
}
