import { useCallback, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { FOCUS_RING, ROW_CHOSEN, ROW_ITEM, Tooltip } from '@agenthix/ui/primitives'
import { usePanelSlotState } from './SlotContext'
import { panelsOfRail, railPanel } from './slotPlaces'
import type { RailSlot } from './PanelSlot'

/**
 * One rail place (P5, P8–P11, L4). A place with a panel brings it up on a press (with its landing page), from the
 * keyboard (→ or Space alone) and, while the slot floats, on a rest of the pointer; it says whether it is open
 * (`aria-expanded`). Its tooltip shows only while the slot is docked and its own panel is not open (P9). Which place is lit
 * is the slot's to say (L4); without a slot (a phone), the address's.
 */
export function RailLink({ railTo, to, label, active, onClick, children }: {
  railTo: string
  to: string
  label: string
  /** The page is this place, by its address. */
  active: boolean
  onClick: (e: MouseEvent) => void
  children: ReactNode
}) {
  const slot = usePanelSlotState() as RailSlot | null
  const panel = slot ? railPanel(railTo) : undefined
  const open = !!panel && !!slot && (slot.docked === panel.id || slot.floating === panel.id)
  const lit = slot ? slot.litRail === railTo : active
  // The place whose panel floats keeps the look the pointer gave it, after the pointer leaves too (a press, a failed
  // panel held open): lit stays the one place L4 names.
  const floats = !!panel && !!slot && slot.floating === panel.id && !lit
  // While the slot floats (the kept choice, or no room to dock), a place with a panel shows no tooltip: its panel opens
  // after the rest and names it, so no name appears and vanishes first. While docked, a rest shows the name only (P8, P9).
  const nameless = open || (!!panel && !!slot && !(slot.keepOpen && slot.canDock))

  const ref = useCallback((el: HTMLAnchorElement | null) => {
    if (!slot) return
    for (const def of panelsOfRail(railTo)) slot.railRef(def.id, el)
  // The slot's functions keep their identity; the rail item's places do not change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [railTo, slot?.railRef])

  const press = (e: MouseEvent) => {
    onClick(e)
    if (!slot || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    // A place with no panel of its own (Home, Chat, Agents) is a choice too: a floating panel closes (P1, P10).
    if (panel) slot.press(panel.id, new URL(to, 'http://x').pathname)
    else slot.dismiss()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!panel || !slot || (e.key !== 'ArrowRight' && e.key !== ' ')) return
    e.preventDefault()
    // Docked on Home or Chat, which dock nothing: the key goes to the place with its panel docked, as Enter does (P1).
    if (slot.keepOpen && slot.canDock && slot.noPanel) (e.currentTarget as HTMLElement).click()
    else slot.openAlone(panel.id)
  }

  return (
    <Tooltip label={label} disabled={nameless}>
      <Link
        ref={ref}
        to={to}
        onClick={press}
        onKeyDown={onKeyDown}
        onMouseEnter={() => slot?.restOn(panel?.id ?? null)}
        onMouseLeave={() => slot?.leaveRail()}
        aria-label={label}
        aria-current={lit ? 'page' : undefined}
        data-floating={floats || undefined}
        aria-expanded={panel && slot ? open : undefined}
        className={`relative flex h-9 w-9 items-center justify-center rounded-lg ${FOCUS_RING} ${lit ? ROW_CHOSEN : ROW_ITEM} ${floats ? 'bg-surface-hover text-text-primary' : ''}`}
      >
        {children}
      </Link>
    </Tooltip>
  )
}
