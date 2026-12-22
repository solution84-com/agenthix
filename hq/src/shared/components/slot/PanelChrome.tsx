import { useEffect, useId, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { PanelLeft } from 'lucide-react'
import { BUTTON_GHOST, Tooltip } from '@agenthix/ui/primitives'
import { useDock } from '../../../dock/DockContext'
import { usePanelSlotState, useSlotPanel } from './SlotContext'
import { PHONE_LAYER_BODY, PhoneLayerChrome, PhoneLayerHeader } from './PhoneLayer'

/** What ↓ and ↑ move between in a panel: its controls, never those inside a switcher that opened from it. */
const ITEMS = 'a[href], button:not([disabled]), input:not([disabled])'

function panelItems(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(ITEMS)).filter((el) => !el.closest('[role="dialog"]'))
}

/** The accent ring, drawn inside the body so the panel's edge does not clip it (P11). */
const BODY_FOCUS = 'focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-accent'

const opensHere = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

/** The words of the keep-open control (P6, P13). */
export const KEEP_OPEN = 'Keep the panel open'
export const LET_FLOAT = 'Let the panel float'
export const NEEDS_WIDER = 'Needs a wider window to keep the panel open'
export const NEEDS_ROOM = 'Needs more room beside the conversation to keep the panel open'

/**
 * Keep-open: a panel-sidebar icon, never a pin (P6, R4), a toggle button saying what it does. Where the window or the
 * dock leaves no room it shows as unavailable, its reason in the tooltip and as its description: the window, or the
 * room the dock takes (P13, P14).
 */
export function KeepOpenButton() {
  const { keepOpen, mode } = useSlotPanel()
  const reason = useId()
  // A phone has no keep-open (L15).
  if (mode === 'drawer') return null
  const label = !keepOpen.available ? KEEP_OPEN : keepOpen.pressed ? LET_FLOAT : KEEP_OPEN
  const why = keepOpen.unavailable === 'room' ? NEEDS_ROOM : NEEDS_WIDER
  // Keep-open sits at the panel's right edge: its tooltip opens to the right, over the page, never over the panel.
  return (
    <>
      <Tooltip label={keepOpen.available ? label : why} side="right">
        <button
          type="button"
          data-testid="keep-open"
          aria-label={label}
          aria-pressed={keepOpen.available && keepOpen.pressed}
          aria-disabled={!keepOpen.available || undefined}
          aria-describedby={keepOpen.available ? undefined : reason}
          onClick={() => { if (keepOpen.available) keepOpen.toggle() }}
          className={`flex shrink-0 items-center justify-center rounded-lg p-1 ${BUTTON_GHOST} ${keepOpen.available && keepOpen.pressed ? 'text-text-primary' : 'text-text-muted'} ${keepOpen.available ? '' : 'cursor-not-allowed opacity-50'}`}
        >
          <PanelLeft size={16} aria-hidden />
        </button>
      </Tooltip>
      {!keepOpen.available && <span id={reason} hidden>{why}</span>}
    </>
  )
}

/**
 * The panel's header: the place's name (▾ where it switches) and keep-open (P6); no pin, which is the page's. A panel
 * that is always docked on its pages (Manage organisation) has no keep-open.
 */
export function PanelHeader({ name, keepsOpen = true }: { name: ReactNode; keepsOpen?: boolean }) {
  const { mode } = useSlotPanel()
  if (mode === 'drawer') return <PhoneLayerHeader name={name} />
  return (
    <div data-testid="place-menu-header" className="mb-1 flex shrink-0 items-center gap-0.5 border-b border-border-subtle pb-2">
      <div className="min-w-0 flex-1">{name}</div>
      {keepsOpen && <KeepOpenButton />}
    </div>
  )
}

/** The panel's foot: its one action and its All … link (P16). */
export function PanelFoot({ children }: { children: ReactNode }) {
  const { mode } = useSlotPanel()
  const phone = mode === 'drawer' ? '-mx-3 min-h-11 px-5 text-body' : 'py-2 text-small'
  return <div data-testid="panel-foot" className={`flex shrink-0 items-center gap-3 border-t border-border-subtle ${phone}`}>{children}</div>
}

/** hq's quiet Loading…, in the panel's body (P16). */
export function PanelLoading() {
  return <p data-testid="panel-loading" aria-busy="true" className="px-2 py-1.5 text-small text-text-muted">Loading…</p>
}

/**
 * Holds a floating panel open, whatever the pointer does, while it says its read failed (P17). A docked one is in
 * sight anyway, and holds nothing: a rest on another place still floats that place's panel (P8).
 */
export function useHoldWhileFailed(failed: boolean) {
  const { hold, mode } = useSlotPanel()
  const on = failed && mode === 'floating'
  useEffect(() => {
    hold('failed', on)
    return () => hold('failed', false)
  }, [on, hold])
}

/**
 * A panel as the slot draws it, floating over the page or docked beside the rail (P5, P6): the pointer's rest and
 * leave, the keyboard (P11), a click outside a floating one (P10), and a choice made in it (P3, P8, P15).
 */
export function PanelChrome({ label, children }: { label: string; children: ReactNode }) {
  const { mode } = useSlotPanel()
  if (mode === 'drawer') return <PhoneLayerChrome label={label}>{children}</PhoneLayerChrome>
  return <SlotPanelChrome label={label}>{children}</SlotPanelChrome>
}

function SlotPanelChrome({ label, children }: { label: string; children: ReactNode }) {
  const api = useSlotPanel()
  const slot = usePanelSlotState()
  const dock = useDock()
  const root = useRef<HTMLElement>(null)
  const floating = api.mode === 'floating'

  // Opened from the keyboard, focus goes to the panel's first control, the name ▾ else the first item; after Try again,
  // to its body (P11). A panel saying Loading… is replaced when its read answers, so the focus waits for the content:
  // on the rail item, or after Try again in the Loading… panel's body. It never takes focus from elsewhere.
  useEffect(() => {
    const intent = slot?.focusOnOpen.current
    const el = root.current
    if (!slot || !el || !intent || intent.place !== api.place) return
    const active = document.activeElement
    if (active && active !== document.body && !el.contains(active) && !active.closest('nav[aria-label="Main"]')) {
      slot.focusOnOpen.current = null
      return
    }
    const body = el.querySelector<HTMLElement>('[data-panel-body]')
    if (el.querySelector('[aria-busy="true"]')) {
      if (intent.at === 'body') body?.focus()
      return
    }
    slot.focusOnOpen.current = null
    if (intent.at === 'body') body?.focus()
    else panelItems(el)[0]?.focus()
  })

  // Esc closes a floating panel wherever focus is (after a press it is on the rail item or the page, P10), unless a
  // switcher opened from it or a dialog has the key; inside the panel its own handler below has it first.
  useEffect(() => {
    if (!floating || !slot) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (root.current?.querySelector('[role="dialog"]') || document.querySelector('[aria-modal="true"], [role="alertdialog"]')) return
      slot.dismiss()
      slot.focusRail(api.place)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [floating, slot, api.place])

  // A click outside a floating panel closes it; the rail's own presses are the rail's.
  useEffect(() => {
    if (!floating || !slot) return
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (!target || root.current?.contains(target)) return
      if (target.closest('nav[aria-label="Main"], [aria-modal="true"], [role="alertdialog"]')) return
      slot.dismiss()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [floating, slot])

  if (!slot) return null

  const backToRail = () => slot.focusRail(api.place)
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // A switcher open from the panel has the keys to itself: Esc closes only it (P11).
    if (e.defaultPrevented || (e.target as Element).closest('[role="dialog"]') || e.currentTarget.querySelector('[role="dialog"]')) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = panelItems(e.currentTarget)
      if (!items.length) return
      e.preventDefault()
      const active = document.activeElement as HTMLElement
      const at = items.indexOf(active)
      if (at === -1) {
        // From the panel's body (after Try again): ↓ to its first item (or the foot's), ↑ to the last one above it.
        const below = items.findIndex((i) => !!(active.compareDocumentPosition(i) & (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY)))
        const above = (below === -1 ? items.length : below) - 1
        items[e.key === 'ArrowDown' ? (below === -1 ? items.length - 1 : below) : Math.max(0, above)].focus()
        return
      }
      const next = e.key === 'ArrowDown' ? Math.min(items.length - 1, at + 1) : Math.max(0, at - 1)
      items[next].focus()
    } else if (e.key === 'Escape' || (e.key === 'ArrowLeft' && floating && (e.target as Element).tagName !== 'INPUT')) {
      e.preventDefault()
      if (floating) slot.dismiss()
      backToRail()
    }
  }
  // Leaving a floating panel by Tab closes it (P11); focus that moves to the rail or stays inside does not.
  const onBlur = (e: React.FocusEvent<HTMLElement>) => {
    const to = e.relatedTarget as Element | null
    if (!floating || !to || e.currentTarget.contains(to) || to.closest('[role="dialog"]')) return
    if (!to.closest('nav[aria-label="Main"]')) slot.dismiss()
  }
  // A choice made in the panel: the slot keeps this panel's place, or the one the link names (a project's space). After
  // the link has heard the click, never on capture: a floating panel closes here, and React may redraw between the two
  // phases, which would leave the link to the browser and load the whole page.
  const onClick = (e: MouseEvent<HTMLElement>) => {
    const link = (e.target as Element).closest('a[href]')
    if (!link || !opensHere(e)) return
    const href = link.getAttribute('href') ?? ''
    const place = link.getAttribute('data-slot-place') ?? api.place
    // Over the whole page, the dock first returns to its side (P15).
    if (dock && dock.position === 'expanded') dock.setPosition('docked')
    slot.choose(place, href.startsWith('/') ? new URL(href, 'http://x').pathname : null)
  }

  return (
    <nav
      ref={root}
      aria-label={label}
      data-testid="place-menu"
      data-slot-place={api.place}
      data-mode={api.mode}
      onMouseEnter={slot.enterPanel}
      onMouseLeave={slot.leavePanel}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      onClick={onClick}
      className={`flex w-56 flex-col px-3 pt-3 ${floating
        // Floating in the rail's own fill, as docked, raised by the pop shadow (M1): over a docked panel it never flips.
        ? 'absolute inset-y-0 left-14 z-[15] border-r border-border bg-surface-0 shadow-pop'
        : 'relative hidden h-full shrink-0 border-r border-border-subtle bg-surface-0 lg:flex'}`}
    >
      {children}
    </nav>
  )
}

/** The panel's scrolling middle, between its header and its foot. */
export function PanelBody({ children }: { children: ReactNode }) {
  const { mode } = useSlotPanel()
  const phone = mode === 'drawer' ? `pt-2 ${PHONE_LAYER_BODY}` : ''
  // Focusable, though not in the tab order, so focus can stay in it after Try again (P11).
  return (
    <div data-panel-body tabIndex={-1} className={`min-h-0 flex-1 overflow-y-auto overflow-x-hidden rounded-lg pb-2 outline-none ${BODY_FOCUS} ${phone}`}>
      {children}
    </div>
  )
}
