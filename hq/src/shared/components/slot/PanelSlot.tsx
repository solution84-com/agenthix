import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useLocation } from 'react-router'
import type { PlaceNav } from '../../layouts/placeNavTypes'
import { MAIN_LINKS } from '../sidebar/mainNav'
import { PanelSlotContext, SlotPanelContext, type SlotPanelApi } from './SlotContext'
import { FALLBACK_PLACE, type SlotPlace } from './slotState'
import { placeOfPage, slotPlace } from './slotPlaces'
import { SLOT_PANELS } from './slotPanels'
import { usePanelSlot, type PanelSlot } from './usePanelSlot'
import { useLastPages } from './useLastPages'
import { useRoomForPanel } from './useRoomForPanel'
import { ViewerContext } from '../../viewer'

/** The rail places with no panel, Home and Chat (P1). */
const NO_PANEL_LINKS = MAIN_LINKS.filter((l) => l.to === '/' || l.to === '/chat')

/** The slot as the rail reads it: its state, the rail place lit (L4), and the last page opened in each (P10). */
export type RailSlot = PanelSlot & { litRail: string | null; lastPages: Record<string, string> }

/** The panel shown for a place: its own, or the fallback where it shows only on its own pages (an agent's menu). */
function shownPlace(place: SlotPlace, pageOwner: SlotPlace | null): SlotPlace {
  const def = slotPlace(place)
  return !def || (def.onlyOnItsPages && pageOwner !== place) ? FALLBACK_PLACE : place
}

/**
 * The slot's state for the shell (R1): which place's panel is docked and which floats, the room the main view leaves
 * (measured on `column`), and the place the page belongs to. Drawn with `PanelSlotPanels` beside the rail.
 */
export function useRailSlot({ wide, column, pageNav }: {
  wide: boolean
  column?: RefObject<HTMLElement | null>
  pageNav: PlaceNav | null
}): { slot: RailSlot; pageOwner: SlotPlace | null; pathname: string } {
  const { pathname } = useLocation()
  const pageOwner = placeOfPage(pathname, pageNav)
  // Home and Chat have no panel: on their pages the slot is empty, docked or not, and the rail lights them (P1, L4).
  const noPanel = pageOwner === null && NO_PANEL_LINKS.some((l) => l.active(pathname))
  const dockedNow = useRef(false)
  const room = useRoomForPanel(column, dockedNow)
  // A panel always docked on its own pages (Manage's) is not a choice the slot keeps: leaving its pages, the slot shows
  // what the person had chosen before.
  const always = slotPlace(pageOwner)?.alwaysDocked ? pageOwner : null
  const state = usePanelSlot({ wide, room, addressPlace: always ? null : pageOwner, pathname, noPanel })
  dockedNow.current = state.docked !== null || always !== null
  // Manage's menu is docked on its pages whatever the choice (`alwaysDocked`): it is the area's only way around.
  const shownDocked = always ?? (state.docked ? shownPlace(state.docked, pageOwner) : null)
  // One rail place is lit (L4): the place whose panel is in the slot, so the lit icon is the panel you are looking at
  // (a board opened from the Boards panel keeps Boards lit, S2); else the page's own place, else the rail place the
  // address is (Home or Chat, whose pages dock nothing). A panel standing in for one shown only on its own pages (the
  // fallback) lights nothing of its own.
  const inSlot = always ? slotPlace(always)?.railTo : state.docked && shownDocked === state.docked ? slotPlace(shownDocked)?.railTo : undefined
  const litRail = inSlot
    ?? slotPlace(pageOwner)?.railTo
    ?? MAIN_LINKS.find((l) => l.active(pathname))?.to
    ?? null
  const lastPages = useLastPages(litRail, useContext(ViewerContext))
  const slot = useMemo(() => ({ ...state, docked: shownDocked, litRail, lastPages }), [state, shownDocked, litRail, lastPages])
  return { slot, pageOwner, pathname }
}

/**
 * The last place of each kind a page showed, in this page session only (P4b); never kept in the browser. Shared by the
 * slot and the phone's drawer, which show the same panels.
 */
export function useRememberedPlaces(pageOwner: SlotPlace | null, pageNav: PlaceNav | null) {
  const [remembered, setRemembered] = useState<Record<SlotPlace, PlaceNav>>({})
  const navKey = pageOwner && pageNav ? JSON.stringify(pageNav) : null
  useEffect(() => {
    if (!pageOwner || !navKey) return
    setRemembered((prev) => (JSON.stringify(prev[pageOwner]) === navKey ? prev : { ...prev, [pageOwner]: JSON.parse(navKey) as PlaceNav }))
  }, [pageOwner, navKey])
  const forgetFor = useCallback((place: SlotPlace) => () => {
    setRemembered((prev) => {
      if (!(place in prev)) return prev
      const next = { ...prev }
      delete next[place]
      return next
    })
  }, [])
  return { remembered, forgetFor }
}

/**
 * The slot beside the rail (P1, P5, P6, P8): the docked panel in the layout, or a floating one over the page; while a
 * panel is docked neither the pointer nor the keyboard floats another over it. Each panel is told how it is shown and what it may ask of the slot. A dialog a panel
 * opened is drawn here, so it outlives a floating panel that closes.
 */
export function PanelSlotPanels({ slot, pageNav, pathname, pageOwner }: {
  slot: RailSlot
  pageNav: PlaceNav | null
  pathname: string
  pageOwner: SlotPlace | null
}) {
  const [dialog, setDialog] = useState<ReactNode>(null)
  const { remembered, forgetFor } = useRememberedPlaces(pageOwner, pageNav)

  const apiFor = (place: SlotPlace, mode: SlotPanelApi['mode']): SlotPanelApi => ({
    place,
    mode,
    pageNav: pageOwner === place ? pageNav : null,
    pathname: pageOwner === place ? pathname : '',
    remembered: remembered[place] ?? null,
    forget: forgetFor(place),
    keepOpen: {
      pressed: mode === 'docked',
      available: slot.canDock,
      unavailable: slot.canDock ? undefined : slot.wide ? 'room' : 'narrow',
      toggle: () => slot.setKeepOpen(place, mode !== 'docked'),
    },
    hold: slot.hold,
    showDialog: setDialog,
  })

  const draw = (place: SlotPlace | null, mode: SlotPanelApi['mode']) => {
    const Panel = place ? SLOT_PANELS[place] : undefined
    if (!place || !Panel) return null
    return (
      <SlotPanelContext.Provider key={place} value={apiFor(place, mode)}>
        <Panel />
      </SlotPanelContext.Provider>
    )
  }

  const floating = slot.floating ? shownPlace(slot.floating, pageOwner) : null
  return (
    <PanelSlotContext.Provider value={slot}>
      {/* One list keyed by place, so a panel docked or let float is the same panel, keeping its focus and state. */}
      {[draw(slot.docked, 'docked'), floating !== slot.docked ? draw(floating, 'floating') : null]}
      {dialog}
    </PanelSlotContext.Provider>
  )
}
