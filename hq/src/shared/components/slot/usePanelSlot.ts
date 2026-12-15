import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  EMPTY_SLOT, dockedPlace, floatingPlace, slotReducer, type FloatHow, type SlotPlace,
} from './slotState'
import { useDockedChoice } from './useDockedChoice'

/** Resting this long on a rail place brings up its panel (P5). */
export const HOVER_OPEN_MS = 150
/** A panel brought up by a rest closes this long after the pointer leaves both the rail place and the panel (P5). */
export const HOVER_CLOSE_MS = 300

export interface PanelSlot {
  /** The place docked beside the rail now, or null. */
  docked: SlotPlace | null
  /** The place floating over the page, or null: never while a panel is docked (P8). */
  floating: SlotPlace | null
  floatHow: FloatHow | null
  /** The browser's kept choice: docked (P7). */
  keepOpen: boolean
  /** Keeping open is in effect here: a wide enough window (P13) with room for the main view (P14). */
  canDock: boolean
  /** Keeping open is offered at this width at all (P13). */
  wide: boolean
  /** The page is Home or Chat, beside which nothing is docked (P1). */
  noPanel: boolean
  /** The place the slot holds: the one chosen, or the page's. */
  chosen: SlotPlace | null
  restOn: (place: SlotPlace | null) => void
  leaveRail: () => void
  enterPanel: () => void
  leavePanel: () => void
  /** A press on a rail place, going to `pathname`: the slot keeps that place there, whatever place the page is of (P3, P10). */
  press: (place: SlotPlace, pathname: string) => void
  openAlone: (place: SlotPlace) => void
  /** Something was chosen in `place`'s panel, going to `pathname`: the slot keeps that place across the navigation (P3). */
  choose: (place: SlotPlace, pathname: string | null) => void
  dismiss: () => void
  setKeepOpen: (place: SlotPlace, keep: boolean) => void
  /** A panel holds itself open while a reason stands (a failed read, an open switcher), whatever the pointer does (P17, L6). */
  hold: (reason: string, on: boolean) => void
  held: () => boolean
  /** The rail's own element for each place, for focus to return to (P11). */
  railRef: (place: SlotPlace, el: HTMLElement | null) => void
  focusRail: (place: SlotPlace) => void
  /**
   * Where focus goes in a place's panel once it has its content (P11): its first control after it was opened from the
   * keyboard, its body after Try again. Kept while the panel says Loading…, and dropped when the panel is left.
   */
  focusOnOpen: React.MutableRefObject<FocusIntent | null>
}

/** Focus a panel takes once drawn with its content: `first`, its first control; `body`, its body (P11, P17). */
export type FocusIntent = { place: SlotPlace; at: 'first' | 'body' }

/**
 * The slot's state and its timers. `addressPlace` is the place the page belongs to, which the slot follows on any
 * navigation not made from inside a panel (R2, P4); `pathname` tells it when one happened.
 */
export function usePanelSlot({ wide, room, addressPlace, pathname, noPanel = false }: {
  wide: boolean
  room: boolean
  addressPlace: SlotPlace | null
  pathname: string
  /** The page is Home or Chat: nothing is docked beside it, whatever the slot holds (P1). */
  noPanel?: boolean
}): PanelSlot {
  const [state, dispatch] = useReducer(slotReducer, { ...EMPTY_SLOT, chosen: addressPlace })
  const [keepOpen, setKeepOpenChoice] = useDockedChoice()
  const canDock = wide && room
  const dockedInEffect = keepOpen && canDock
  const docked = noPanel ? null : dockedPlace(state, dockedInEffect)
  const floating = floatingPlace(state, docked)

  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holds = useRef(new Set<string>())
  const [, setHeldTick] = useState(0)
  const rails = useRef(new Map<SlotPlace, HTMLElement>())
  const focusOnOpen = useRef<FocusIntent | null>(null)
  const chosenFor = useRef<string | null>(null)
  const dockedInEffectRef = useRef(dockedInEffect)
  dockedInEffectRef.current = dockedInEffect
  const noPanelRef = useRef(noPanel)
  noPanelRef.current = noPanel

  const clear = (timer: React.MutableRefObject<ReturnType<typeof setTimeout> | null>) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => () => { clear(openTimer); clear(closeTimer) }, [])

  // Any navigation not made from inside a panel follows the page's place; one made from a panel keeps the panel's.
  useEffect(() => {
    if (chosenFor.current !== null && chosenFor.current === pathname) {
      chosenFor.current = null
      return
    }
    chosenFor.current = null
    dispatch({ type: 'follow', place: addressPlace })
  }, [pathname, addressPlace])

  const held = useCallback(() => holds.current.size > 0, [])
  const scheduleClose = useCallback(() => {
    clear(closeTimer)
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null
      if (holds.current.size === 0) dispatch({ type: 'leave' })
    }, HOVER_CLOSE_MS)
  }, [])

  const restOn = useCallback((place: SlotPlace | null) => {
    clear(openTimer)
    if (place === null) return
    openTimer.current = setTimeout(() => {
      openTimer.current = null
      clear(closeTimer)
      // A failed panel or an open switcher keeps its place until it is dismissed (P17).
      if (holds.current.size === 0) dispatch({ type: 'hover', place, docked: dockedInEffectRef.current })
    }, HOVER_OPEN_MS)
  }, [])
  const leaveRail = useCallback(() => { clear(openTimer); scheduleClose() }, [scheduleClose])
  const enterPanel = useCallback(() => clear(closeTimer), [])
  const leavePanel = useCallback(() => scheduleClose(), [scheduleClose])

  const press = useCallback((place: SlotPlace, to: string) => {
    clear(openTimer); clear(closeTimer)
    holds.current.clear()
    focusOnOpen.current = null
    chosenFor.current = to
    // By the choice in effect, not by what is in sight: a press from Home or Chat lands on a page that docks (P1, P7a).
    dispatch({ type: 'press', place, docked: dockedInEffectRef.current })
  }, [])
  const openAlone = useCallback((place: SlotPlace) => {
    clear(openTimer); clear(closeTimer)
    focusOnOpen.current = { place, at: 'first' }
    dispatch({ type: 'openAlone', place, docked: dockedInEffectRef.current })
    setHeldTick((n) => n + 1)
  }, [])
  const choose = useCallback((place: SlotPlace, to: string | null) => {
    clear(openTimer); clear(closeTimer)
    holds.current.clear()
    focusOnOpen.current = null
    chosenFor.current = to
    dispatch({ type: 'choose', place })
  }, [])
  const dismiss = useCallback(() => {
    clear(openTimer); clear(closeTimer)
    holds.current.clear()
    focusOnOpen.current = null
    dispatch({ type: 'dismiss' })
  }, [])
  // Arriving on Home or Chat, however it was reached (Back, a link), leaves no panel floating there (P1).
  useEffect(() => {
    if (noPanelRef.current) dismiss()
  }, [pathname, dismiss])
  const setKeepOpen = useCallback((place: SlotPlace, keep: boolean) => {
    setKeepOpenChoice(keep)
    dispatch({ type: keep ? 'dock' : 'undock', place })
    // Kept open over Home or Chat, which dock nothing: go to the place's landing page, its panel docked there, as a
    // press on its rail item does (P1). Never a docked panel that cannot be seen.
    if (keep && noPanelRef.current) {
      dockedInEffectRef.current = true
      rails.current.get(place)?.click()
    }
  }, [setKeepOpenChoice])
  const hold = useCallback((reason: string, on: boolean) => {
    const had = holds.current.has(reason)
    if (on === had) return
    if (on) holds.current.add(reason)
    else holds.current.delete(reason)
    setHeldTick((n) => n + 1)
  }, [])
  const railRef = useCallback((place: SlotPlace, el: HTMLElement | null) => {
    if (el) rails.current.set(place, el)
    else rails.current.delete(place)
  }, [])
  const focusRail = useCallback((place: SlotPlace) => { rails.current.get(place)?.focus() }, [])

  return useMemo(() => ({
    docked,
    floating,
    floatHow: floating ? state.floating?.how ?? null : null,
    keepOpen,
    canDock,
    wide,
    noPanel,
    chosen: state.chosen,
    restOn, leaveRail, enterPanel, leavePanel, press, openAlone, choose, dismiss, setKeepOpen, hold, held, railRef, focusRail,
    focusOnOpen,
  }), [docked, floating, state.floating?.how, state.chosen, keepOpen, canDock, wide, noPanel, restOn, leaveRail, enterPanel, leavePanel, press, openAlone, choose, dismiss, setKeepOpen, hold, held, railRef, focusRail])
}
