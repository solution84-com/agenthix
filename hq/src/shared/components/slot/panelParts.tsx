import { useCallback, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronDown } from 'lucide-react'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import type { PlaceNav } from '../../layouts/placeNavTypes'
import { ReadFailed } from '../../siteRead'
import { PlaceNavAvatar } from '../sidebar/PlacePanel'
import { PanelBody, PanelChrome, PanelHeader, PanelLoading, useHoldWhileFailed } from './PanelChrome'
import { usePanelSlotState, useSlotPanel } from './SlotContext'

export const NAME_BUTTON = `flex min-w-0 max-w-full items-center gap-1.5 rounded-lg px-1 py-1 hover:bg-surface-hover active:bg-surface-pressed ${FOCUS_RING}`
export const FOOT_LINK = `rounded text-link hover:underline ${FOCUS_RING}`
/** A foot's one action: muted, so only the All … link beside it is in the link colour (P16). */
export const FOOT_ACTION = `flex items-center gap-1 rounded text-text-secondary hover:text-text-primary ${FOCUS_RING}`

/**
 * The place's avatar and name, and its ▾ where the name opens a switcher. The name takes the header's room beside
 * keep-open: one line when it fits, wrapping onto a second, clamped there, only when it must (design-2 S1).
 */
export function PlaceName({ nav, switches }: { nav: PlaceNav; switches: boolean }) {
  return (
    <>
      <PlaceNavAvatar nav={nav} size="sm" />
      <span title={nav.name} className="min-w-0 line-clamp-2 break-words text-left text-body font-medium text-text-primary">{nav.name}</span>
      {switches && <ChevronDown size={14} aria-hidden className="shrink-0 text-text-muted" />}
    </>
  )
}

/** A name that only opens the place (an agent's): no switcher. */
export function PlaceNameLink({ nav }: { nav: PlaceNav }) {
  return <Link to={nav.homePath} className={NAME_BUTTON}><PlaceName nav={nav} switches={false} /></Link>
}

/** While a switcher opened from a floating panel is open, the panel stays, whatever the pointer does (L6). */
export function useHoldWhileSwitching(): (open: boolean) => void {
  const { hold, mode } = useSlotPanel()
  return useCallback((open: boolean) => hold('switcher', open && mode === 'floating'), [hold, mode])
}

/** A panel's header with a plain title (a place before anything in it is chosen): the title and keep-open. */
export function TitleHeader({ title }: { title: string }) {
  return <PanelHeader name={<span className="block truncate px-1 py-1 text-body font-medium text-text-primary">{title}</span>} />
}

/** A panel whose read is under way: its title, keep-open, and hq's quiet Loading… (P16). */
export function LoadingPanel({ title }: { title: string }) {
  return (
    <PanelChrome label={`${title} menu`}>
      <TitleHeader title={title} />
      <PanelBody><PanelLoading /></PanelBody>
    </PanelChrome>
  )
}

/**
 * A panel whose read failed: its title and keep-open only (no ✕), the read-failure words and Try again, and it stays
 * open until Esc or a click outside (P17).
 */
export function FailedPanel({ title, what, error, retry, foot }: {
  title: string
  what: string
  error: unknown
  retry: () => void
  foot?: ReactNode
}) {
  useHoldWhileFailed(true)
  const slot = usePanelSlotState()
  const { place } = useSlotPanel()
  // Try again pressed from the keyboard: focus stays in the panel's body while it reads again, whatever it shows next (P11).
  const again = () => {
    if (slot && document.activeElement?.closest('[data-testid="place-menu"]')) slot.focusOnOpen.current = { place, at: 'body' }
    retry()
  }
  return (
    <PanelChrome label={`${title} menu`}>
      <TitleHeader title={title} />
      <PanelBody><div data-testid="panel-failed"><ReadFailed error={error} what={what} retry={again} /></div></PanelBody>
      {foot}
    </PanelChrome>
  )
}
