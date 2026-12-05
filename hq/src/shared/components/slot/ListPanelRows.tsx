import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { Pin } from 'lucide-react'
import { FOCUS_RING_INSET, GroupHeading, PlaceAvatar, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import type { ListPlaceItem, ListPlaceKind } from '@agenthix/core'
import { ReadFailedLine } from '../../siteRead'
import { ROW, ROW_PIN_ROOM, RowPin } from '../sidebar/RowPin'
import { YOUR_SPACE_HREF, YOUR_SPACE_MARK } from '../sidebar/spaceNav'
import { PanelLoading } from './PanelChrome'
import { isCurrent } from './listPanelView'
import type { MoreState } from './useListPanel'

/**
 * Where Pinned's and every date's heading sits (L11): the design system's group heading, with space above it and no
 * line. It sticks to the top of the panel's body while its group is scrolled, opaque, so the group at the top keeps
 * its name.
 */
const HEADING_PLACE = 'sticky top-0 z-[1] px-2 pt-3 pb-0.5'

/**
 * Pinned is what you keep, not your history, so it sits on a quiet raised block (L11): the screen's tone, one step up
 * from the panel's in light and dark, rounded, with a hairline so it holds its edge on light's near-white. A row's
 * hover and the chosen row's fill are steps above it, as on the screen. Not clipped (no `overflow-hidden`), so its
 * heading still sticks to the panel's body; the heading takes the block's fill and its rounded top instead.
 */
const PINNED_BLOCK = 'mb-1 rounded-lg border border-border-subtle bg-surface-1 pb-1'
/** A date group: plain, with space above it unless it is the first group of the list. */
const DATE_GROUP = 'mt-2 first-of-type:mt-0'

/**
 * How a list panel draws a row: whether it carries a pin and whether a project's mark leads it. A row opens its
 * item's `href`, which HQ sends as the page keeps it, so a choice is one navigation the slot holds its panel across (P3).
 */
export type RowLook = {
  kind: ListPlaceKind
  /** False on a phone (P20). */
  pinnable: (item: ListPlaceItem) => boolean
  /** The Projects and Workrooms panels' rows lead with the project's mark, as the project switcher's do. */
  avatars?: boolean
  /** In the phone drawer: a one-line row is padded to 44 px to tap. */
  phone?: boolean
}

/** Projects and Workrooms list projects themselves, so their rows have no line saying which project. */
const ONE_LINE: ListPlaceKind[] = ['PROJECT', 'WORKROOM']

/**
 * A row (L11): the item's name, and a quiet second line saying where it lives (its project, or where an item in no
 * project lives instead), so two of one name are told apart, on a phone too. The line describes the link rather than
 * naming it, so the row's name is the item's. Each line ends in an ellipsis when too long; the tooltip holds the whole
 * name. The page open now is highlighted. Its pin shows on hover or focus (`RowPin`); none on a phone.
 */
export function ListRow({ item, look }: { item: ListPlaceItem; look: RowLook }) {
  const { pathname, search } = useLocation()
  const whereId = useId()
  const href = item.href
  const here = isCurrent(href, pathname, search)
  const pin = look.pinnable(item)
  // Your space's own project is opened under its own address; its mark is Your space's, as in the switcher.
  const yours = new URL(href, 'http://hq').pathname === YOUR_SPACE_HREF
  const where = ONE_LINE.includes(look.kind) ? null : (item.projectName ?? item.livesIn ?? null)
  return (
    <li {...ROW} data-item={item.id} className={`group relative flex items-center rounded-lg ${here ? ROW_CHOSEN : ROW_ITEM}`}>
      <Link
        to={href}
        title={item.name}
        aria-current={here ? 'page' : undefined}
        aria-describedby={where ? whereId : undefined}
        className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 ${look.phone && !where ? 'py-2.5' : 'py-1.5'} text-body ${pin ? ROW_PIN_ROOM.panel : ''} ${FOCUS_RING_INSET}`}
      >
        {look.avatars && <PlaceAvatar kind="project" id={yours ? YOUR_SPACE_MARK : item.id} name={item.name} size="sm" />}
        <span className="min-w-0 flex-auto">
          <span className="block truncate">{item.name}</span>
          {where && <span id={whereId} aria-hidden className="block truncate text-micro text-text-muted">{where}</span>}
        </span>
      </Link>
      {pin && <RowPin kind={look.kind} itemId={item.id} name={item.name} inPanel />}
    </li>
  )
}

/**
 * A group under its heading; with no heading (Find's results), a plain list. Pinned is drawn on its raised block with
 * a pin in its heading; a date group plain.
 */
export function ListGroup({ heading, label, items, look, pinned }: { heading?: string; label: string; items: ListPlaceItem[]; look: RowLook; pinned?: boolean }) {
  return (
    <section aria-label={label} className={pinned ? PINNED_BLOCK : heading ? DATE_GROUP : undefined}>
      {heading && (
        <GroupHeading className={`${HEADING_PLACE} ${pinned ? 'flex items-center gap-1 rounded-t-lg bg-surface-1' : 'bg-surface-0'}`}>
          {pinned && <Pin size={11} aria-hidden />}
          {heading}
        </GroupHeading>
      )}
      <ul className="space-y-0.5">{items.map((i) => <ListRow key={i.id} item={i} look={look} />)}</ul>
    </section>
  )
}

/**
 * The end of a list that has more: the next page is read once this comes into view as the person scrolls. While it
 * is read it says Loading…; a page that failed says so in one line, with Try again (P17), and the rows above stay.
 */
export function MoreRows({ hasMore, more, onMore, what }: { hasMore: boolean; more: MoreState; onMore: () => void; what: string }) {
  if (more.error) return <div className="px-2 pt-2"><ReadFailedLine error={more.error} what={what} retry={more.retry} /></div>
  if (more.busy) return <PanelLoading />
  if (!hasMore) return null
  return <Sentinel onSeen={onMore} />
}

function Sentinel({ onSeen }: { onSeen: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const latest = useRef(onSeen)
  latest.current = onSeen
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    // The panel's body is what scrolls: measured against it, the next page is asked for a little before the end.
    const root = el.closest<HTMLElement>('[data-panel-body]')
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) latest.current()
    }, { root, rootMargin: '0px 0px 160px 0px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return <div ref={ref} data-testid="list-more" aria-hidden className="h-px" />
}

/** One line in the panel's body: an empty list's words, or Find's "No … matches." */
export function BodyLine({ children, testId }: { children: ReactNode; testId?: string }) {
  return <p data-testid={testId} className="px-2 py-1.5 text-small text-text-muted">{children}</p>
}
