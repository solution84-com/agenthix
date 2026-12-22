import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Plus } from 'lucide-react'
import { FOCUS_RING_INSET, MenuHeading, PlaceAvatar, ROW_ITEM } from '@agenthix/ui/primitives'
import { useNewTaskPlacesRead } from '../../../projects/pages/NewTaskInMenu'
import { ReadFailedLine } from '../../siteRead'
import { PanelFoot } from './PanelChrome'
import { FOOT_ACTION, FOOT_LINK, useHoldWhileSwitching } from './panelParts'
import { usePhoneLayer } from './SlotContext'

const ACTION = FOOT_ACTION

/** A list panel's foot (P16): its one action, where it has one, and its All … link. */
export function ListPanelFoot({ action, all }: { action?: { label: string; href: string } | 'newTask'; all: { label: string; href: string } }) {
  return (
    <PanelFoot>
      {action === 'newTask' ? <NewTaskAction /> : action && <Link to={action.href} className={ACTION}><Plus size={13} aria-hidden />{action.label}</Link>}
      <Link to={all.href} className={`ml-auto ${FOOT_LINK}`}>{all.label} →</Link>
    </PanelFoot>
  )
}

/**
 * New task asks where first, as on Your tasks (Y1): a pop-up to the right of the panel, as the switchers open (L6),
 * listing the projects the person works in and their own space. Esc closes only it; the panel stays while it is open.
 * In the phone's drawer the list replaces the drawer's second layer instead, as a switcher does (L15).
 */
function NewTaskAction() {
  const phone = usePhoneLayer()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const onSwitcher = useHoldWhileSwitching()
  useEffect(() => { onSwitcher(open) }, [open, onSwitcher])
  useEffect(() => () => onSwitcher(false), [onSwitcher])
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!pop.current?.contains(t) && !button.current?.contains(t)) setOpen(false)
    }
    // Esc closes it wherever focus is: in it, or still on New task while its places are read.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const press = phone
    ? () => phone.showSwitcher({ title: 'New task in…', list: <div className="min-h-0 flex-1 overflow-y-auto p-2"><NewTaskPlaceRows onChoose={phone.close} /></div> })
    : () => setOpen((v) => !v)
  return (
    <>
      <button ref={button} type="button" data-opens-switcher aria-haspopup="dialog" aria-expanded={open} onClick={press} className={ACTION}>
        <Plus size={13} aria-hidden />New task
      </button>
      {open && <NewTaskPlaces popRef={pop} onChoose={() => setOpen(false)} />}
    </>
  )
}

/**
 * The places a new task can go in, each opening its New task page; a read that failed says so, with Try again, never a
 * shorter list or Loading… for ever (P17). In the pop-up, focus goes to the first control once there is one.
 */
function NewTaskPlaceRows({ onChoose, focusFirst = false }: { onChoose: () => void; focusFirst?: boolean }) {
  const { places, failed } = useNewTaskPlacesRead()
  const rows = useRef<HTMLDivElement>(null)
  const ready = places.length > 0
  const failing = !!failed
  useEffect(() => {
    if (focusFirst && (ready || failing)) rows.current?.querySelector<HTMLElement>('a[href], button')?.focus()
  }, [focusFirst, ready, failing])
  return (
    <div ref={rows} className="contents">
      {failed && <div className="px-3 py-2"><ReadFailedLine error={failed.error} what={failed.what} retry={failed.retry} /></div>}
      {!failed && !ready && <p className="px-3 py-2 text-small text-text-muted">Loading…</p>}
      {places.map((p) => (
        <Link
          key={p.id}
          to={`/projects/${encodeURIComponent(p.key)}/tasks/new`}
          onClick={onChoose}
          className={`flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-body ${ROW_ITEM} ${FOCUS_RING_INSET}`}
        >
          <PlaceAvatar kind="project" id={p.id} name={p.name} size="sm" />
          <span className="min-w-0 flex-1 truncate">{p.name}</span>
        </Link>
      ))}
    </div>
  )
}

function NewTaskPlaces({ popRef, onChoose }: {
  popRef: React.RefObject<HTMLDivElement | null>
  onChoose: () => void
}) {
  return (
    <div
      ref={popRef}
      role="dialog"
      aria-label="New task in"
      className="absolute bottom-2 left-full z-30 ml-1 max-h-[70vh] w-64 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-pop"
    >
      <MenuHeading label="New task in…" />
      <NewTaskPlaceRows onChoose={onChoose} focusFirst />
    </div>
  )
}
