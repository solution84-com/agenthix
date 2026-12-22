import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Plus, Search } from 'lucide-react'
import { Button, FOCUS_RING } from '@agenthix/ui/primitives'
import { useQuery, getProjects } from 'wasp/client/operations'
import { filterInbox, NO_FILTERS, type InboxConversation } from '../shared/conversations/inbox'
import { useConversationInbox } from './useConversationInbox'
import { InboxRow } from './InboxRow'
import { InboxDayList } from './InboxDayList'
import { DockPlacePicker } from './DockPlacePicker'
import { DockListMenu } from './DockListMenu'
import { AgentsLine, BackButton, BarButton, ListBar, MaximiseButton, SearchBox, SearchScope } from './DockListBars'
import { ChoosingBar, UndoLine, useChoosing, useForEach, useListActions } from './listChoosing'
import {
  ALL_PLACES, agentChoices, basePathOf, inListPlace, listPlaceName, placeRefOf, projectsToTalkIn, readListAgents, readListPlace,
  rememberListAgents, rememberListPlace, withAnyAgent, type ListPlace, type ProjectToTalkIn,
} from './listPlace'
import type { PlaceRef } from './startPlace'

/** How many rows show at first, and how many more each *Show older* adds. */
export const PAGE = 40

type Mode = 'list' | 'search' | 'archived'

/**
 * The Conversations view of the right panel, the one list of conversations (polish round 1, g2-future, g2-agents-2,
 * g2-archive-3): every conversation newest first, or one place's, with the agents chosen in ⋯; unread ones bold with
 * their count, never reordered. One bar: Place ▾ · ⌕ · ⤢ · ⋯. ⌕ and ⋯ › Archived conversations are views of their own
 * (← or Esc back to the list as it was); ⋯ › Select ticks several to mark read, archive or unarchive. It stays mounted
 * while another view shows, so its place, agents, search and scroll are kept.
 */
export function DockConversationList({ visible, openId, maximised, phoneEnds, onChoose, onNew, onMaximise, onRestore }: {
  /** Shown in the panel now: its scroll is put back as it was. */
  visible: boolean
  openId: string | null
  maximised: boolean
  /** On a phone, the panel's ⌄ before the bar's controls and ⋮ after them. */
  phoneEnds?: { start: ReactNode; end: ReactNode }
  onChoose: (conversationId: string, basePath: string) => void
  /** *New conversation here*, from a place with none. */
  onNew: (place: PlaceRef) => void
  /** ⤢ and ⤡; none where the list cannot be maximised (a phone). */
  onMaximise?: () => void
  onRestore?: () => void
}) {
  const { inbox } = useConversationInbox()
  const [place, setPlace] = useState<ListPlace>(readListPlace)
  useKeepPlaceValid(place, (next) => { setPlace(next); rememberListPlace(next) })
  const [agentIds, setAgentIds] = useState<string[]>(readListAgents)
  const [mode, setMode] = useState<Mode>('list')
  const [search, setSearch] = useState('')
  const [searchAll, setSearchAll] = useState(false)
  const [shown, setShown] = useState(PAGE)
  const [undo, setUndo] = useState<InboxConversation[] | null>(null)
  const choosing = useChoosing()
  const { run, problemLine } = useForEach()
  const act = useListActions()
  const shownRows = useRef<InboxConversation[]>([])

  const chooseAgents = (ids: string[]) => { setAgentIds(ids); rememberListAgents(ids); setShown(PAGE) }
  const choices = useMemo(() => agentChoices(inbox.conversations, ALL_PLACES), [inbox.conversations])
  const names = useMemo(() => {
    const byId = new Map([...choices.inPlace, ...choices.rest].map((a) => [a.id, a.name]))
    return agentIds.flatMap((id) => byId.get(id) ?? [])
  }, [choices, agentIds])
  const leave = () => { setMode('list'); setSearchAll(false); choosing.stop() }
  const area = useRef<HTMLDivElement>(null)
  const kept = useRef(new Map<string, number>())
  // Esc from inside the list leaves Select first, then a view of its own (search, Archived). A menu open in front takes it first.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return
    if (choosing.choosing) { e.preventDefault(); choosing.stop(); area.current?.focus() } else if (mode !== 'list') { e.preventDefault(); leave(); area.current?.focus() }
  }
  const startChoosing = () => { choosing.start(); area.current?.focus() }

  const picked = () => shownRows.current.filter((c) => choosing.chosen.has(c.id))
  const after = (result: { failed: InboxConversation[] }) => {
    if (result.failed.length) choosing.keep(result.failed.map((c) => c.id))
    else choosing.stop()
  }
  const markRead = async () => after(await run(picked(), act.markRead))
  const archive = async () => {
    const result = await run(picked(), act.archive)
    if (result.done.length) setUndo(result.done)
    after(result)
  }
  const unarchive = async () => after(await run(picked(), act.unarchive))
  const markAllRead = () => { void run(inbox.conversations.filter((c) => c.unread > 0 && inListPlace(c, place) && withAnyAgent(c, agentIds)), act.markRead) }
  const undoArchive = () => { const rows = undo ?? []; setUndo(null); void run(rows, act.unarchive) }

  const menu = (
    <DockListMenu
      place={place} agentIds={agentIds} names={names} conversations={inbox.conversations} inArchived={mode === 'archived'}
      onAgents={chooseAgents} onArchived={() => { choosing.stop(); setMode('archived'); area.current?.focus() }} onSelect={startChoosing} onMarkAllRead={markAllRead}
    />
  )
  const maximise = onMaximise && onRestore ? <MaximiseButton maximised={maximised} onMaximise={onMaximise} onRestore={onRestore} /> : null

  return (
    <div ref={area} tabIndex={-1} onKeyDown={onKeyDown} data-testid="dock-conversations" data-mode={mode} className="flex min-h-0 flex-1 flex-col outline-none">
      <ListBar>
        {phoneEnds?.start}
        {choosing.choosing ? (
          <ChoosingBar
            count={choosing.chosen.size} archived={mode === 'archived'}
            onMarkRead={() => void markRead()} onArchive={() => void archive()} onUnarchive={() => void unarchive()} onCancel={choosing.stop}
          />
        ) : mode === 'search' ? (
          <>
            <BackButton label="Back to the list" onBack={leave} />
            <SearchBox search={search} onSearch={(v) => { setSearch(v); setShown(PAGE) }} />
            {maximise}
          </>
        ) : mode === 'archived' ? (
          <>
            <BackButton label="Back to the list" onBack={leave} />
            <h2 className="min-w-0 flex-1 truncate text-body font-medium text-text-primary">
              Archived <span className="font-normal text-text-muted">· {listPlaceName(place)}</span>
            </h2>
            {maximise}
            {menu}
          </>
        ) : (
          <>
            <DockPlacePicker place={place} onChoose={(next) => { setPlace(next); rememberListPlace(next); setShown(PAGE) }} />
            <BarButton label="Search conversations" onClick={() => setMode('search')}><Search size={16} aria-hidden /></BarButton>
            {maximise}
            {menu}
          </>
        )}
        {phoneEnds?.end}
      </ListBar>
      {mode === 'search' && <SearchScope place={place} names={names} all={searchAll} onWiden={() => setSearchAll(true)} />}
      {mode !== 'search' && names.length > 0 && <AgentsLine names={names} onShowAll={() => chooseAgents([])} />}
      {undo && <UndoLine count={undo.length} onUndo={undoArchive} onGone={() => setUndo(null)} />}
      {problemLine}
      <ListBody
        key={mode === 'archived' ? 'archived' : 'open'}
        archived={mode === 'archived'}
        visible={visible} mode={mode} maximised={maximised} kept={kept}
        place={searchAll && mode === 'search' ? ALL_PLACES : place}
        agentIds={searchAll && mode === 'search' ? [] : agentIds}
        search={mode === 'search' ? search : ''}
        shown={shown} onMore={() => setShown((n) => n + PAGE)}
        openId={openId}
        selected={choosing.choosing ? choosing.chosen : null}
        rowsOut={shownRows}
        onRow={(c) => (choosing.choosing ? choosing.toggle(c.id) : onChoose(c.id, basePathOf(c.place)))}
        empty={mode === 'search'
          ? <p className="px-2 py-3 text-small text-text-muted">{search.trim() ? 'No conversation matches that.' : 'Type to search titles, agents, places and the latest line.'}</p>
          : mode === 'archived'
            ? <p className="px-2 py-3 text-small text-text-muted">Nothing is archived{place.kind === 'all' ? '' : ` in ${listPlaceName(place)}`}{names.length ? ' with these agents' : ''}.</p>
            : names.length
              ? <p className="px-2 py-3 text-small text-text-muted">No conversation here has these agents in it.</p>
              : <EmptyPlace place={place} onNew={() => onNew(placeRefOf(place))} />}
      />
    </div>
  )
}

/** The rows of the view shown: the open conversations, or (in Archived) the archived ones. */
function ListBody({ archived, visible, mode, maximised, kept, place, agentIds, search, shown, onMore, openId, selected, rowsOut, onRow, empty }: {
  archived: boolean
  visible: boolean
  mode: Mode
  maximised: boolean
  /** Each view's scroll, held above the body, which is drawn afresh for Archived. */
  kept: { current: Map<string, number> }
  place: ListPlace
  agentIds: readonly string[]
  search: string
  shown: number
  onMore: () => void
  openId: string | null
  selected: ReadonlySet<string> | null
  rowsOut: { current: InboxConversation[] }
  onRow: (c: InboxConversation) => void
  empty: ReactNode
}) {
  const { inbox, loaded, unread, stale } = useConversationInbox(archived)
  const scroller = useKeptScroll(visible, mode, kept)
  const rows = useMemo(
    () => filterInbox(inbox.conversations.filter((c) => inListPlace(c, place) && withAnyAgent(c, agentIds)), NO_FILTERS, search),
    [inbox.conversations, place, agentIds, search],
  )
  rowsOut.current = rows
  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
      <div className={`relative ${maximised ? 'mx-auto w-full max-w-3xl' : ''}`}>
        {!loaded
          ? unread ?? <p className="px-2 py-3 text-small text-text-muted">Loading…</p>
          : <Rows rows={rows} shown={shown} openId={openId} oneHome={place.kind !== 'all'} searching={mode === 'search'} selected={selected} onRow={onRow} empty={empty} />}
        {/* On the first heading's line, where there is room, so no row and no Show older moves; under the words of an empty list. */}
        {stale && <div data-testid="stale-line" className={rows.length > 0 ? 'absolute right-2 top-2 whitespace-nowrap bg-surface-1 pl-2 [&_[data-read-at]]:hidden' : 'px-2'}>{stale}</div>}
        {loaded && rows.length > shown && (
          <p className="flex justify-center px-2 pt-2">
            <button type="button" onClick={onMore} className={`rounded text-small font-medium text-link hover:underline ${FOCUS_RING}`}>Show older</button>
          </p>
        )}
      </div>
    </div>
  )
}

function Rows({ rows, shown, openId, oneHome, searching, selected, onRow, empty }: {
  rows: InboxConversation[]
  shown: number
  openId: string | null
  /** One place's list: no place tile on the faces. */
  oneHome: boolean
  searching: boolean
  /** While selecting, the ticked rows: each row then carries its tick box. */
  selected: ReadonlySet<string> | null
  onRow: (c: InboxConversation) => void
  empty: ReactNode
}) {
  if (rows.length === 0) return <>{empty}</>
  const row = (c: InboxConversation) => (
    <InboxRow
      key={c.id} conversation={c} open={c.id === openId} showPlace={!oneHome} withLastLine unreadOnly
      selected={selected ? selected.has(c.id) : undefined} onChoose={() => onRow(c)}
    />
  )
  if (searching) {
    return (
      <>
        <h3 className="px-2 pb-1 pt-3 text-micro font-medium uppercase tracking-wide text-text-muted">{rows.length} {rows.length === 1 ? 'conversation' : 'conversations'}</h3>
        <ul aria-label="Found">{rows.slice(0, shown).map(row)}</ul>
      </>
    )
  }
  return <InboxDayList rows={rows.slice(0, shown)} label="Conversations" row={row} />
}

/** A place with no conversations (g2-future z6) says so and offers to start one there. */
function EmptyPlace({ place, onNew }: { place: ListPlace; onNew: () => void }) {
  if (place.kind === 'all') return <p className="px-2 py-3 text-small text-text-muted">No conversations yet.</p>
  return (
    <div data-testid="dock-empty-place" className="flex flex-col items-center gap-3 px-2 py-8 text-center text-small text-text-muted">
      <p>No conversations in {listPlaceName(place)} yet.</p>
      <Button type="button" variant="secondary" size="sm" onClick={onNew} leadingIcon={<Plus size={14} aria-hidden />}>New conversation here</Button>
    </div>
  )
}

/**
 * The place kept on this browser is checked against the projects HQ lists to the person now: one they can no longer
 * talk in (lost access, or another person signed in) is never named, and the list shows All.
 */
function useKeepPlaceValid(place: ListPlace, onGone: (next: ListPlace) => void) {
  const { data } = useQuery(getProjects, undefined, { enabled: place.kind === 'project' })
  const gone = place.kind === 'project' && !!data && !projectsToTalkIn(data as ProjectToTalkIn[]).some((p) => p.id === place.id)
  useEffect(() => { if (gone) onGone(ALL_PLACES) }, [gone]) // eslint-disable-line react-hooks/exhaustive-deps -- once each time it goes
}

/**
 * The list's scroll, put back when it is shown again (a hidden view keeps no layout, so the browser may lose it). Each
 * of its views (the list, the search, Archived) keeps its own.
 */
function useKeptScroll(visible: boolean, which: string, kept: { current: Map<string, number> }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !visible) return
    const onScroll = () => kept.current.set(which, el.scrollTop)
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [visible, which, kept])
  useLayoutEffect(() => {
    if (visible && ref.current) ref.current.scrollTop = kept.current.get(which) ?? 0
  }, [visible, which, kept])
  return ref
}
