import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, List, Pin, UserRound } from 'lucide-react'
import { useQuery, getPins, getProjects } from 'wasp/client/operations'
import { FOCUS_RING, FOCUS_RING_INSET, PlaceAvatar, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { ReadFailure } from '@agenthix/ui/attention'
import { FindField } from '../shared/components/slot/ListPanel'
import { findProjects, projectGroups, type PinRef } from '../shared/components/sidebar/projectChoices'
import { useSwitcherRecent } from '../shared/components/sidebar/useSwitcherRecent'
import { ALL_PLACES, YOUR_SPACE, listPlaceName, projectsToTalkIn, sameListPlace, type ListPlace, type ProjectToTalkIn } from './listPlace'

/**
 * The Conversations list's place selector (g2-future z2): the place shown, ▾, opening a finder like the left panel's
 * Projects: Find a project, All conversations, Your space, then the projects pinned and opened last (the left panel's
 * own pins and Recent), and *All projects…* for the rest. A choice changes the list only; nothing is navigated to.
 */
export function DockPlacePicker({ place, onChoose }: { place: ListPlace; onChoose: (place: ListPlace) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Ahead of the panel's own Esc: only the finder closes.
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true) }
  }, [open])
  const choose = (next: ListPlace) => { setOpen(false); onChoose(next) }
  return (
    <div className="relative min-w-0 flex-1">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Showing ${listPlaceName(place)}: choose a place`}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border border-border px-2 text-left text-body font-medium text-text-primary hover:bg-surface-hover ${FOCUS_RING}`}
      >
        <PlaceMark place={place} />
        <span className="min-w-0 flex-1 truncate">{listPlaceName(place)}</span>
        <ChevronDown size={14} aria-hidden className="shrink-0 text-text-muted" />
      </button>
      {open && (
        <div ref={box} role="dialog" aria-label="Choose a place" data-testid="dock-place-picker" className="absolute inset-x-0 top-full z-20 mt-1 flex max-h-[60vh] flex-col rounded-xl border border-border bg-popover p-2 shadow-pop">
          <PlaceChoices place={place} onChoose={choose} />
        </div>
      )}
    </div>
  )
}

function PlaceChoices({ place, onChoose }: { place: ListPlace; onChoose: (place: ListPlace) => void }) {
  const [search, setSearch] = useState('')
  const [everyProject, setEveryProject] = useState(false)
  const projectsRead = useQuery(getProjects)
  const projectData = projectsRead.data
  // Pins and Recent only order the list: without them, every project is still under All projects….
  const { data: pins } = useQuery(getPins)
  const opened = useSwitcherRecent('PROJECT')
  const projects = projectsToTalkIn((projectData ?? []) as ProjectToTalkIn[])
  const pinnedIds = new Set(((pins ?? []) as PinRef[]).filter((p) => p.kind === 'PROJECT').map((p) => p.itemId))
  const row = (p: ProjectToTalkIn) => {
    const choice: ListPlace = { kind: 'project', id: p.id, key: p.key, name: p.name }
    return <Choice key={p.id} place={choice} chosen={sameListPlace(place, choice)} pinned={pinnedIds.has(p.id)} onChoose={onChoose} />
  }
  const searching = search.trim() !== ''
  const groups = projectGroups(projects, (pins ?? []) as PinRef[], opened.ids)
  return (
    <>
      <FindField label="Find a project…" value={search} onChange={setSearch} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!projectData && projectsRead.error ? (
          <>
            <Choice place={ALL_PLACES} chosen={place.kind === 'all'} onChoose={onChoose} />
            <Choice place={YOUR_SPACE} chosen={place.kind === 'space'} onChoose={onChoose} />
            <ReadFailure what="Your projects" error={projectsRead.error} retry={() => { void projectsRead.refetch() }} />
          </>
        ) : searching ? (
          <Group heading="Projects">{findProjects(projects, search).map(row)}</Group>
        ) : (
          <>
            <Choice place={ALL_PLACES} chosen={place.kind === 'all'} onChoose={onChoose} />
            <Choice place={YOUR_SPACE} chosen={place.kind === 'space'} onChoose={onChoose} />
            {everyProject ? (
              <Group heading="All projects">{[...projects].sort((a, b) => a.name.localeCompare(b.name)).map(row)}</Group>
            ) : (
              <>
                {groups.pinned.length > 0 && <Group heading="Pinned">{groups.pinned.map(row)}</Group>}
                {groups.recent.length > 0 && <Group heading="Recent">{groups.recent.map(row)}</Group>}
                {opened.line && <Group heading="Recent"><div className="px-2 py-1.5">{opened.line}</div></Group>}
                {projects.length > 0 && (
                  <button type="button" onClick={() => setEveryProject(true)} className={`flex w-full items-center rounded-lg px-2 py-1.5 text-left text-body text-text-secondary ${ROW_ITEM} ${FOCUS_RING_INSET}`}>
                    All projects…
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </>
  )
}

function Group({ heading, children }: { heading: string; children: ReactNode }) {
  const rows = Array.isArray(children) ? children : [children]
  return (
    <section aria-label={heading} className="py-1">
      <h3 className="px-2 pb-0.5 pt-1 text-micro font-medium uppercase tracking-wide text-text-muted">{heading}</h3>
      {rows.length > 0 ? children : <p className="px-2 py-1.5 text-small text-text-muted">No project matches.</p>}
    </section>
  )
}

function Choice({ place, chosen, pinned = false, onChoose }: { place: ListPlace; chosen: boolean; pinned?: boolean; onChoose: (place: ListPlace) => void }) {
  return (
    <button
      type="button"
      aria-current={chosen ? 'true' : undefined}
      onClick={() => onChoose(place)}
      className={`flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-body ${chosen ? ROW_CHOSEN : ROW_ITEM} ${FOCUS_RING_INSET}`}
    >
      <PlaceMark place={place} />
      <span className="min-w-0 flex-1 truncate">{listPlaceName(place)}</span>
      {pinned && <Pin size={12} aria-label="Pinned" className="shrink-0 text-text-muted" />}
    </button>
  )
}

function PlaceMark({ place }: { place: ListPlace }) {
  if (place.kind === 'project') return <PlaceAvatar kind="project" id={place.id} name={place.name} size="xs" />
  const Icon = place.kind === 'space' ? UserRound : List
  return (
    <span aria-hidden className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] bg-surface-3 text-text-secondary">
      <Icon size={12} />
    </span>
  )
}
