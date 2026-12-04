import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Search } from 'lucide-react'
import { FIELD, FOCUS_RING, FOCUS_RING_INSET, PlaceAvatar, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useQuery, getPins, getSpaces } from 'wasp/client/operations'
import { PinButton } from '../../../pins/components/PinButton'
import type { PinnedItem } from '../../../pins/pinTypes'
import { ReadFailedLine } from '../../siteRead'
import { ALL_SPACES_HREF, SWITCHER_SEARCH_FROM, findSpaces, readRecentSpaces, switcherGroups, type SpaceChoice } from './spaceChoices'
import { spaceHref, spaceMarkId, spaceName } from './spaceNav'

/**
 * The space switcher (N6, N7): Pinned (Your space, then the spaces the person pinned, in that order), then Recent (the
 * three spaces last opened in this browser that are not pinned, hidden when there are none), and All spaces once at
 * the foot. From eight spaces a search lists every space the person can see, A–Z, in place of both groups. The space
 * shown is marked *here*. A team space's row has its pin, shown on hover or focus (`pinShown`: always, on a phone).
 * A failed read of the spaces keeps the list open and says so, with Try again (§6). Until the pins are read Pinned is
 * Your space alone; a read of them that kept failing says so under it, with Try again, and switching still works.
 */
export function SpaceSwitcherList({ currentId, onChoose, pinShown = false }: {
  currentId: string | null
  onChoose: () => void
  pinShown?: boolean
}) {
  const spaces = useQuery(getSpaces)
  const pinsQuery = useQuery(getPins)
  const pins = pinsQuery.data
  const pinsRead = useBackgroundRead(pinsQuery, { what: 'Your pins' })
  const all = (spaces.data ?? []) as SpaceChoice[]
  const [search, setSearch] = useState('')
  const pinnedIds = ((pins ?? []) as PinnedItem[]).filter((p) => p.kind === 'SPACE').map((p) => p.itemId)
  const { pinned, recent } = switcherGroups(all, pinnedIds, readRecentSpaces())
  const found = search.trim() ? findSpaces(all, search) : null

  const row = (s: SpaceChoice) => {
    const here = s.id === currentId
    const name = spaceName(s)
    return (
      <div key={s.id} className={`group flex items-center pr-2 ${here ? ROW_CHOSEN : ROW_ITEM}`}>
        <Link
          to={spaceHref(s)}
          onClick={onChoose}
          aria-current={here ? 'page' : undefined}
          className={`flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-3 text-body ${FOCUS_RING_INSET}`}
        >
          <PlaceAvatar kind="project" id={spaceMarkId(s)} name={name} size="sm" />
          <span className="min-w-0 flex-1 truncate">{name}</span>
          {here && <span className="shrink-0 text-small text-text-muted">here</span>}
        </Link>
        {s.kind === 'TEAM' && (
          <PinButton
            kind="SPACE"
            itemId={s.id}
            says={{ pin: `Pin ${name}`, unpin: `Unpin ${name}` }}
            unpinIcon
            className={`-my-1 shrink-0 ${pinShown ? '' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`}
          />
        )}
      </div>
    )
  }

  const group = (heading: string, rows: SpaceChoice[], foot?: ReactNode) => rows.length > 0 && (
    <section aria-label={heading} className="py-1">
      <h3 className="px-3 pt-1 pb-0.5 text-micro font-medium uppercase tracking-wide text-text-muted">{heading}</h3>
      {rows.map(row)}
      {foot}
    </section>
  )

  const body = spaces.data === undefined
    ? (spaces.error
      ? <div className="px-3 py-2"><ReadFailedLine error={spaces.error} what="Spaces" retry={() => { void spaces.refetch() }} /></div>
      : <p className="px-3 py-2 text-small text-text-muted">Loading…</p>)
    : found
      ? (found.length ? group('Spaces', found) : <p className="px-3 py-2 text-small text-text-muted">No space matches.</p>)
      : <>
          {group('Pinned', pinned, pinsRead.failedWithoutData ? <div className="px-3 py-1.5">{pinsRead.nudge}</div> : undefined)}
          {group('Recent', recent)}
        </>

  return (
    <div className="flex min-h-0 flex-col">
      {all.length >= SWITCHER_SEARCH_FROM && (
        <label className="relative mx-3 my-2 block shrink-0">
          <span className="sr-only">Find a space</span>
          <Search size={13} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="search"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a space"
            className={`w-full rounded-lg py-1.5 pl-8 pr-2.5 text-small ${FIELD}`}
          />
        </label>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
      <Link to={ALL_SPACES_HREF} onClick={onChoose} className={`rounded shrink-0 border-t border-border-subtle px-3 py-2 text-small text-link hover:underline ${FOCUS_RING}`}>
        All spaces →
      </Link>
    </div>
  )
}

/** A space's name ▾, which opens the switcher under it; a click outside or Esc closes it, and focus returns. */
export function SpaceSwitcherButton({ currentId, label, className, children }: {
  currentId: string | null
  label: string
  className: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const close = () => { setOpen(false); opener.current?.focus() }
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); opener.current?.focus() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <span className="relative min-w-0">
      <button ref={opener} type="button" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={className}>
        {children}
      </button>
      {open && (
        <>
          <div data-testid="space-switcher-outside" className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="dialog" aria-label="Switch space" className="absolute left-0 top-full z-40 mt-1 flex max-h-[70vh] w-64 flex-col rounded-xl border border-border bg-popover shadow-pop">
            <SpaceSwitcherList currentId={currentId} onChoose={close} />
          </div>
        </>
      )}
    </span>
  )
}
