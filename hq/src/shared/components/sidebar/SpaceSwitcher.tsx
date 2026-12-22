import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Search } from 'lucide-react'
import { FIELD, FOCUS_RING, FOCUS_RING_INSET, PlaceAvatar, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useQuery, getPins, getSpaces } from 'wasp/client/operations'
import { ROW, ROW_PIN_ROOM, RowPin, useRowPinFocus } from './RowPin'
import type { PinnedItem } from '../../../pins/pinTypes'
import { ReadFailedLine } from '../../siteRead'
import { ALL_SPACES_HREF, findSpaces, switcherGroups, type SpaceChoice } from './spaceChoices'
import { spaceHref, spaceMarkId, spaceName } from './spaceNav'
import { SWITCHER_SEARCH_FROM, switcherPlacement, useSwitcherOpen, type SwitcherSide } from './switcherOpen'
import { useSwitcherRecent } from './useSwitcherRecent'
import { usePhoneLayer } from '../slot/SlotContext'

/**
 * The space switcher (N6, N7): Pinned (Your space, then the spaces the person pinned, in that order), then Recent (the
 * three spaces HQ lists as last opened (the same on every device) that are not pinned, hidden when there are none), or, before either holds a
 * team space, Your spaces (the team spaces the person is in), and All spaces once at
 * the foot. From eight spaces a search lists every space the person can see, A–Z, in place of both groups. The space
 * shown is its highlighted row, with no word beside it. A team space's row has its pin, on hover or focus only, and
 * none on a phone (`noPins`).
 * A failed read of the spaces keeps the list open and says so, with Try again (§6). Until the pins are read Pinned is
 * Your space alone; a read of them that kept failing says so under it, with Try again, and switching still works. Recent
 * that could not be read says so in its place, over Your spaces.
 */
export function SpaceSwitcherList({ currentId, onChoose, noPins = false, allSpacesFoot = true }: {
  currentId: string | null
  onChoose: () => void
  /** A phone's rows: no pin, the room is the name's. */
  noPins?: boolean
  /** All spaces at the list's foot; the Spaces panel has it once, at its own foot instead (L6). */
  allSpacesFoot?: boolean
}) {
  const spaces = useQuery(getSpaces)
  const pinsQuery = useQuery(getPins)
  const pins = pinsQuery.data
  const pinsRead = useBackgroundRead(pinsQuery, { what: 'Your pins' })
  const all = (spaces.data ?? []) as SpaceChoice[]
  const opened = useSwitcherRecent('SPACE')
  const [search, setSearch] = useState('')
  const pinnedIds = ((pins ?? []) as PinnedItem[]).filter((p) => p.kind === 'SPACE').map((p) => p.itemId)
  const { pinned, recent, yours } = switcherGroups(all, pinnedIds, opened.ids, opened.failed)
  const found = search.trim() ? findSpaces(all, search) : null
  const keepFocus = useRowPinFocus<HTMLDivElement>()

  const row = (s: SpaceChoice) => {
    const here = s.id === currentId
    const name = spaceName(s)
    const pinned = s.kind === 'TEAM' && !noPins
    return (
      <div key={s.id} {...ROW} className={`group relative flex items-center ${here ? ROW_CHOSEN : ROW_ITEM}`}>
        <Link
          to={spaceHref(s)}
          onClick={onChoose}
          aria-current={here ? 'page' : undefined}
          className={`flex min-w-0 flex-1 items-center gap-2 px-3 py-1.5 text-body ${pinned ? ROW_PIN_ROOM.switcher : ''} ${FOCUS_RING_INSET}`}
        >
          <PlaceAvatar kind="project" id={spaceMarkId(s)} name={name} size="sm" />
          <span className="min-w-0 flex-1 truncate">{name}</span>
        </Link>
        {pinned && <RowPin kind="SPACE" itemId={s.id} name={name} />}
      </div>
    )
  }

  const group = (heading: string, rows: SpaceChoice[], foot?: ReactNode) => (rows.length > 0 || foot) && (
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
          {group('Recent', recent, opened.line ? <div className="px-3 py-1.5">{opened.line}</div> : undefined)}
          {group('Your spaces', yours)}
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
      <div {...keepFocus} className="min-h-0 flex-1 overflow-y-auto outline-none">{body}</div>
      {allSpacesFoot && (
        <Link to={ALL_SPACES_HREF} onClick={onChoose} className={`rounded shrink-0 border-t border-border-subtle px-3 py-2 text-small text-link hover:underline ${FOCUS_RING}`}>
          All spaces →
        </Link>
      )}
    </div>
  )
}

/**
 * A space's name ▾, which opens the switcher under it, or in the Spaces panel to the right of the panel (L6); ↓ opens
 * it too (P11). A click outside or Esc closes it, and focus returns.
 */
export function SpaceSwitcherButton({ currentId, label, className, children, side = 'below', onOpenChange }: {
  currentId: string | null
  label: string
  className: string
  children: ReactNode
  /** `right`: beside the panel the button is in, never over it; the panel is the pop-up's positioned ancestor. */
  side?: SwitcherSide
  onOpenChange?: (open: boolean) => void
}) {
  const { open, setOpen, opener, close, onKeyDown } = useSwitcherOpen(onOpenChange)
  const phone = usePhoneLayer()
  // In the phone's drawer the switcher replaces the second layer, never a third (L15).
  const press = phone
    ? () => phone.showSwitcher({ title: 'Switch space', list: <SpaceSwitcherList currentId={currentId} onChoose={phone.close} noPins /> })
    : () => setOpen(!open)

  return (
    <span className={side === 'below' ? 'relative min-w-0' : 'min-w-0'}>
      <button ref={opener} type="button" data-opens-switcher aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={press} onKeyDown={phone ? undefined : onKeyDown} className={className}>
        {children}
      </button>
      {open && (
        <>
          <div data-testid="space-switcher-outside" className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="dialog" aria-label="Switch space" className={`${switcherPlacement(side)} z-40 flex max-h-[70vh] w-64 flex-col rounded-xl border border-border bg-popover shadow-pop`}>
            <SpaceSwitcherList currentId={currentId} onChoose={close} allSpacesFoot={side === 'below'} />
          </div>
        </>
      )}
    </span>
  )
}
