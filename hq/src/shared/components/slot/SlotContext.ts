import { createContext, useContext, type ReactNode } from 'react'
import type { PlaceNav } from '../../layouts/placeNavTypes'
import type { PanelSlot } from './usePanelSlot'
import type { SlotPlace } from './slotState'

/** The slot as the rail reads it: null where no slot is drawn (a phone's drawer). */
export const PanelSlotContext = createContext<PanelSlot | null>(null)

export function usePanelSlotState(): PanelSlot | null {
  return useContext(PanelSlotContext)
}

/** What a panel drawn in the slot is told: how it is shown, the page it is beside, and what it may ask of the slot. */
export interface SlotPanelApi {
  place: SlotPlace
  /** `drawer`: the second layer of the phone's one drawer (places.md §5), with no keep-open. */
  mode: 'docked' | 'floating' | 'drawer'
  /** The place the page hands the shell (a project's, an agent's, Your space's), or the space of its address. */
  pageNav: PlaceNav | null
  pathname: string
  /**
   * The last place of this panel's kind a page showed in this page session (never kept across a reload, P4b), for a
   * panel that shows it beside another page; `forget` drops it when the server says it is not there (P4).
   */
  remembered: PlaceNav | null
  forget: () => void
  /** `unavailable`: why keeping open is not offered now, a narrow window or no room beside the dock (P13, P14). */
  keepOpen: { pressed: boolean; available: boolean; unavailable?: 'narrow' | 'room'; toggle: () => void }
  hold: (reason: string, on: boolean) => void
  /** Draws a dialog the panel opened (New project) above the slot, so it outlives a floating panel that closes. */
  showDialog: (node: ReactNode | null) => void
}

export const SlotPanelContext = createContext<SlotPanelApi | null>(null)

export function useSlotPanel(): SlotPanelApi {
  const api = useContext(SlotPanelContext)
  if (!api) throw new Error('A slot panel is drawn only inside the panel slot')
  return api
}

/** A switcher shown in place of the drawer's second layer (L15): its title and its list. */
export interface PhoneSwitcher {
  title: string
  list: ReactNode
}

/** What a panel drawn as the phone drawer's second layer may ask of the drawer (L14–L17b). */
export interface PhoneLayerApi {
  /** ‹ back: to the places, or from a switcher to the panel. */
  back: () => void
  close: () => void
  /** Shows a switcher in place of the panel: never a third layer (L15). */
  showSwitcher: (switcher: PhoneSwitcher) => void
}

export const PhoneLayerContext = createContext<PhoneLayerApi | null>(null)

/** The phone drawer's layer the caller is drawn in, or null on a computer. */
export function usePhoneLayer(): PhoneLayerApi | null {
  return useContext(PhoneLayerContext)
}
