/** Where the View panel is (roadmap.md RD5a): pure. */
import { MIN_MAIN_VIEW } from '../../../../../shared/components/slot/slotState'

/** The panel's width, docked or floating (`w-66` in `ViewPanel`). */
export const VIEW_PANEL_PX = 264

/** As the person left it. `away`: it floated only for want of room and was put away; it docks again when there is room. */
export interface KeptView { open: boolean; docked: boolean; away: boolean }
/** The first time: closed, and docked when it is opened. */
export const FIRST_VIEW: KeptView = { open: false, docked: true, away: false }

export type ViewPlace = 'docked' | 'floating' | 'sheet' | null

/** Whether the roadmap keeps the room every main view keeps with the panel docked beside it. `width`: both together; 0, not laid out. */
export const roomToDock = (width: number): boolean => width <= 0 || width - VIEW_PANEL_PX >= MIN_MAIN_VIEW

export function viewPlace({ open, docked, away }: KeptView, { phone, room, sheet }: { phone: boolean; room: boolean; /** Opened on a phone, where nothing is kept. */ sheet: boolean }): ViewPlace {
  if (phone) return sheet ? 'sheet' : null
  if (!open) return null
  if (!docked) return 'floating'
  return room ? 'docked' : away ? null : 'floating'
}

const KEY = 'roadmap-view-panel'

export function readKeptView(storage: Pick<Storage, 'getItem'>): KeptView {
  const is = (storage.getItem(KEY) ?? '').split(' ')
  return is.includes('open') || is.includes('closed') ? { open: is.includes('open'), docked: !is.includes('undocked'), away: is.includes('away') } : FIRST_VIEW
}
export const writeKeptView = (storage: Pick<Storage, 'setItem'>, { open, docked, away }: KeptView): void =>
  storage.setItem(KEY, [open ? 'open' : 'closed', docked ? 'docked' : 'undocked', ...(away ? ['away'] : [])].join(' '))
