import { useMemo, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { FIELD, FOCUS_RING } from '@agenthix/ui/primitives'
import type { ListPlaceKind } from '@agenthix/core'
import { ReadFailed } from '../../siteRead'
import { SilentSitesLine } from '../../../storage/pages/SilentSitesLine'
import { useRowPinFocus } from '../sidebar/RowPin'
import { PanelBody, PanelChrome, PanelLoading, useHoldWhileFailed } from './PanelChrome'
import { FailedPanel, TitleHeader } from './panelParts'
import { useSlotPanel } from './SlotContext'
import { PHONE_LAYER_BODY } from './PhoneLayer'
import { BodyLine, ListGroup, MoreRows, type RowLook } from './ListPanelRows'
import { byDate } from './listPanelView'
import { useFindInPlace, useRecentList, type FindRead, type RecentRead } from './useListPanel'
import { useAtPanel } from './useAtPanel'

/** What one place hands the list panel: its kind, its words and its foot (places.md §4; panel-slot.md P16). */
export type ListPanelConfig = {
  kind: ListPlaceKind
  title: string
  /** The read-failure words' subject: "Your boards" could not be read. */
  what: string
  /** Find's placeholder and label: "Find a board". */
  find: string
  /** Find with no result: "No board matches." */
  noMatch: string
  /** The one line with nothing pinned or opened (L13b, P16). */
  empty: string
  foot: ReactNode
  /** The place's own section, fixed above the list: Your tasks' filters only. */
  section?: ReactNode
  avatars?: boolean
}

/** Your space is always there and never pinned, so its Workroom (which opens at `/space?tool=runs`) is not either. */
const isYourSpaceRoom = (href: string) => href === '/space' || href.startsWith('/space?')

export function FindField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="relative my-1 block shrink-0">
      <span className="sr-only">{label}</span>
      <Search size={13} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        className={`w-full rounded-lg py-1.5 pl-8 pr-2.5 text-small ${FIELD} ${FOCUS_RING}`}
      />
    </label>
  )
}

function Found({ found, config, look }: { found: FindRead; config: ListPanelConfig; look: RowLook }) {
  if (found.error) return <div data-testid="panel-failed"><ReadFailed error={found.error} what={config.what} retry={found.refetch} /></div>
  if (found.loading) return <PanelLoading />
  return (
    <>
      <SilentSitesLine unanswered={found.unanswered} className="px-2 pt-1" />
      {found.items.length === 0
        ? <BodyLine testId="panel-no-match">{config.noMatch}</BodyLine>
        : <ListGroup label="Found" items={found.items} look={look} />}
      <MoreRows hasMore={found.hasMore} more={found.more} onMore={found.loadMore} what={config.what} />
    </>
  )
}

function PinnedAndRecent({ list, config, look }: { list: RecentRead; config: ListPanelConfig; look: RowLook }) {
  const groups = useMemo(() => byDate(list.recent, new Date()), [list.recent])
  const nothing = list.pinned.length === 0 && list.recent.length === 0 && !list.hasMore
  return (
    <>
      <SilentSitesLine unanswered={list.unanswered} className="px-2 pt-1" />
      {list.pinned.length > 0 && <ListGroup heading="Pinned" label="Pinned" items={list.pinned} look={look} pinned />}
      {groups.map((g) => <ListGroup key={g.heading} heading={g.heading} label={g.heading} items={g.items} look={look} />)}
      <MoreRows hasMore={list.hasMore} more={list.more} onMore={list.loadMore} what={config.what} />
      {nothing && list.unanswered.length === 0 && <BodyLine testId="panel-empty">{config.empty}</BodyLine>}
    </>
  )
}

/** A failed search or page is held in sight, as a failed panel is, until Esc or a click outside (P17). */
function HoldWhileFailed({ failed }: { failed: boolean }) {
  useHoldWhileFailed(failed)
  return null
}

/**
 * One list panel for Boards, Your tasks, Your artefacts, Workspaces, Routines, Workrooms, and Projects before any
 * project (places.md §4, L10–L13b): the name and keep-open; Find, always, whose results replace the list while it is
 * in use; the place's own section; Pinned; Recent by date, read on as the person scrolls; the foot. Loading, empty and
 * failed in its own body (P16, P17). Read from HQ for the viewer at every open (R3).
 */
export function ListPanel({ config }: { config: ListPanelConfig }) {
  const { mode } = useSlotPanel()
  const [typed, setTyped] = useState('')
  const [atPanel, probe] = useAtPanel()
  const list = useRecentList(config.kind, atPanel)
  const found = useFindInPlace(config.kind, typed)
  const keepFocus = useRowPinFocus<HTMLDivElement>()
  const phone = mode === 'drawer'
  const look: RowLook = {
    kind: config.kind,
    pinnable: (item) => !phone && !(config.kind === 'WORKROOM' && isYourSpaceRoom(item.href)),
    avatars: config.avatars,
    phone,
  }

  if (list.error) {
    return <FailedPanel title={config.title} what={config.what} error={list.error} retry={list.refetch} foot={config.foot} />
  }
  return (
    <PanelChrome label={`${config.title} menu`}>
      <span ref={probe} hidden />
      <HoldWhileFailed failed={!!(found.error || found.more.error || list.more.error)} />
      <TitleHeader title={config.title} />
      <FindField label={config.find} value={typed} onChange={setTyped} />
      {config.section && <div data-testid="panel-section" className={`shrink-0 border-b border-border-subtle pb-1.5 ${phone ? PHONE_LAYER_BODY : ''}`}>{config.section}</div>}
      <PanelBody>
        <div data-testid="row-list" {...keepFocus} className="outline-none">
          {found.text
            ? <Found found={found} config={config} look={look} />
            : list.loaded ? <PinnedAndRecent list={list} config={config} look={look} /> : <PanelLoading />}
        </div>
      </PanelBody>
      {config.foot}
    </PanelChrome>
  )
}
