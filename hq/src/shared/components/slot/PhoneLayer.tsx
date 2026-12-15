import type { MouseEvent, ReactNode } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { TOP_BAR_BUTTON } from '../../layouts/topBarStyles'
import { usePhoneLayer, useSlotPanel } from './SlotContext'

/** The rows of a panel in the drawer: 40 px to tap and the drawer's reading size (the board's screen 10). */
export const PHONE_LAYER_BODY = '[&_a]:min-h-10 [&_.text-body]:text-reading'

/** The drawer's header row: 56 px, as its first layer's. */
export const PHONE_LAYER_HEAD = 'flex h-14 shrink-0 items-center gap-1 border-b border-border-subtle px-1'

/** ✕: closes the drawer from either layer (L17b). */
export function CloseDrawerButton({ onClose }: { onClose: () => void }) {
  return <button type="button" onClick={onClose} aria-label="Close the menu" className={TOP_BAR_BUTTON}><X size={18} aria-hidden /></button>
}

/** The second layer's header (L14): ‹ back, the place's name (▾ where it switches), ✕. No keep-open, and no pin (L15). */
export function PhoneLayerHeader({ name, backLabel = 'Back to the menu' }: { name: ReactNode; backLabel?: string }) {
  const layer = usePhoneLayer()
  if (!layer) return null
  return (
    <div data-testid="place-menu-header" className={`-mx-3 ${PHONE_LAYER_HEAD}`}>
      <button type="button" onClick={layer.back} aria-label={backLabel} className={TOP_BAR_BUTTON}><ChevronLeft size={18} aria-hidden /></button>
      <div className="min-w-0 flex-1">{name}</div>
      <CloseDrawerButton onClose={layer.close} />
    </div>
  )
}

const opensHere = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

/**
 * A panel drawn as the drawer's second layer: the drawer's whole width and height. Choosing anything in it, a section
 * or an item, closes the drawer and shows the page (L17), even where only the address's query changes (a section).
 */
export function PhoneLayerChrome({ label, children }: { label: string; children: ReactNode }) {
  const api = useSlotPanel()
  const layer = usePhoneLayer()
  // After the link has heard the click, as in `SlotPanelChrome`.
  const onClick = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as Element).closest('a[href]') && opensHere(e)) layer?.close()
  }
  return (
    <nav
      aria-label={label}
      data-testid="place-menu"
      data-slot-place={api.place}
      data-mode="drawer"
      onClick={onClick}
      className="flex min-h-0 flex-1 flex-col px-3"
    >
      {children}
    </nav>
  )
}
