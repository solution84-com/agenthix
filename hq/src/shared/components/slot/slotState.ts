/**
 * The panel slot's state (navigation spec, panel-slot.md §1–§4), as pure logic: which place's panel the slot holds,
 * which one floats over the page, and whether it may be kept open at this width. The timers and the browser's storage are in
 * `usePanelSlot`; the panels themselves are in `slotPanels.tsx`.
 */

/** A place with a panel, by its registry id (`slotPanels.tsx`): `spaces`, `projects`, `agent`, … */
export type SlotPlace = string

/** How a floating panel came up: a rest of the pointer closes with the pointer; a press stays until dismissed (P10). */
export type FloatHow = 'hover' | 'press'

export interface SlotState {
  /** The place the person chose (R2): the panel the slot holds, docked or not. Null until one is chosen or deep-linked. */
  chosen: SlotPlace | null
  /** A panel floating over the page; never over a docked one (P8). */
  floating: { place: SlotPlace; how: FloatHow } | null
}

export const EMPTY_SLOT: SlotState = { chosen: null, floating: null }

/** With no place to show, the slot shows the Projects panel before any project (P4, places.md L10). */
export const FALLBACK_PLACE: SlotPlace = 'projects'

/** The panel's width, beside the rail or floating over the page (P5). */
export const PANEL_WIDTH = 224

/** The narrowest the main view may be with a panel docked beside it (P14). */
export const MIN_MAIN_VIEW = 600

export type SlotAction =
  | { type: 'hover'; place: SlotPlace; docked: boolean }
  | { type: 'leave' }
  | { type: 'press'; place: SlotPlace; docked: boolean }
  | { type: 'openAlone'; place: SlotPlace; docked: boolean }
  | { type: 'choose'; place: SlotPlace }
  | { type: 'dismiss' }
  | { type: 'follow'; place: SlotPlace | null }
  | { type: 'dock'; place: SlotPlace }
  | { type: 'undock'; place: SlotPlace }

export function slotReducer(state: SlotState, action: SlotAction): SlotState {
  switch (action.type) {
    case 'hover':
      // While the slot is docked (the kept choice, with room) a rest floats nothing, on Home and Chat too: the rail item
      // shows its name only, and a press swaps (P8, P9). `docked` is that choice, not whether a panel is in sight.
      if (action.docked) return state.floating?.how === 'hover' ? { ...state, floating: null } : state
      // A pressed panel is not replaced by a rest on its own item.
      if (state.floating?.place === action.place) return state
      return { ...state, floating: { place: action.place, how: 'hover' } }
    case 'leave':
      return state.floating?.how === 'hover' ? { ...state, floating: null } : state
    case 'press':
      return { chosen: action.place, floating: action.docked ? null : { place: action.place, how: 'press' } }
    case 'openAlone':
      // While a panel is docked the keyboard swaps it, as a press does, without leaving the page (P7a, P8, P11).
      if (action.docked) return { chosen: action.place, floating: null }
      return { ...state, floating: { place: action.place, how: 'press' } }
    case 'choose':
      return { chosen: action.place, floating: null }
    case 'dismiss':
      return state.floating ? { ...state, floating: null } : state
    case 'follow':
      // A page that belongs to a place with a panel shows that place's (R2, P4); any other keeps the one chosen.
      return action.place && action.place !== state.chosen ? { ...state, chosen: action.place } : state
    case 'dock':
      return { chosen: action.place, floating: null }
    case 'undock':
      // Let the panel float: it stays in sight, as a pressed one does, until Esc, a click outside or a choice.
      return { chosen: action.place, floating: { place: action.place, how: 'press' } }
  }
}

/**
 * The place whose panel is docked now, while keeping open is in effect: the one chosen. Before any place is chosen a
 * page without a panel (Home, Chat, Library) shows none (the rail at rest); the fallback is for a place whose panel is
 * due but cannot show (P4).
 */
export function dockedPlace(state: SlotState, dockedInEffect: boolean): SlotPlace | null {
  return dockedInEffect ? state.chosen : null
}

/** The place whose panel floats now: never the one already docked. */
export function floatingPlace(state: SlotState, docked: SlotPlace | null): SlotPlace | null {
  return state.floating && state.floating.place !== docked ? state.floating.place : null
}

/**
 * Whether a docked panel leaves the main view room (P14): the width the main view would have with the panel docked,
 * from its width now and whether the panel is docked now, so the answer does not flap as the panel comes and goes. It
 * floats only when the main view would be narrower than the minimum: at 1280 px with a 400 px dock the main view keeps
 * exactly 600 px, and the panel stays docked. An unknown width (no layout, as in a unit test) leaves room.
 */
export function leavesRoom(mainWidth: number | null, panelDockedNow: boolean): boolean {
  if (mainWidth === null || mainWidth <= 0) return true
  const withPanel = panelDockedNow ? mainWidth : mainWidth - PANEL_WIDTH
  return withPanel >= MIN_MAIN_VIEW
}

/** The storage key of the slot's one choice, docked or floating (P7). */
export const DOCKED_KEY = 'panelSlotDocked'
/** Today's menu toggle, read once and replaced (P7). */
export const OLD_HIDDEN_KEY = 'placeMenuHidden'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * Docked or floating, as this browser keeps it: docked by default; a browser that had today's menu hidden starts
 * floating. Today's choice is read once, written as the slot's, and removed.
 */
export function readDockedChoice(store: Store): boolean {
  const kept = store.getItem(DOCKED_KEY)
  if (kept === '1' || kept === '0') return kept === '1'
  const docked = store.getItem(OLD_HIDDEN_KEY) !== '1'
  store.setItem(DOCKED_KEY, docked ? '1' : '0')
  store.removeItem(OLD_HIDDEN_KEY)
  return docked
}

export function writeDockedChoice(store: Store, docked: boolean): void {
  store.setItem(DOCKED_KEY, docked ? '1' : '0')
}
