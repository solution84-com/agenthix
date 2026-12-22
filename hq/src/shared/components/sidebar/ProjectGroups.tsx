import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { FOCUS_RING_INSET, PlaceAvatar, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { YOUR_SPACE_MARK } from './spaceNav'
import { ROW, ROW_PIN_ROOM, RowPin, useRowPinFocus } from './RowPin'
import { useSwitcherRecent } from './useSwitcherRecent'
import { findProjects, projectGroups, type PinRef, type ProjectChoice } from './projectChoices'

/**
 * A project switcher's list, Find a project's and the Projects panel's before any project alike: Pinned, then Recent,
 * or Your projects before either holds one (`projectGroups`); while searching, every project given that matches, A–Z,
 * under Projects. Recent that could not be read says so in its place, over Your projects. The project shown is its highlighted row, with nothing beside it; a closed one is marked. Each row
 * has its pin on hover or focus (`RowPin`), none on a phone.
 */
export function ProjectGroups({ projects, pins, search, currentId, hrefOf, onChoose, inPanel = false, noPins = false, noFallback = false }: {
  projects: ProjectChoice[]
  pins: PinRef[]
  search: string
  currentId: string | null
  hrefOf: (project: ProjectChoice) => string
  onChoose?: () => void
  /** In the panel itself, its rows inset as the panel's; otherwise a switcher's, edge to edge. */
  inPanel?: boolean
  /** A phone's rows: no pin, the room is the name's. */
  noPins?: boolean
  /** With nothing pinned or opened, the words that say so and not every project they are in. */
  noFallback?: boolean
}) {
  const pad = inPanel ? 'px-2' : 'px-3'
  const keepFocus = useRowPinFocus<HTMLDivElement>()
  const opened = useSwitcherRecent('PROJECT')
  const row = (p: ProjectChoice) => {
    const here = p.id === currentId
    // Your space's own project is always there, and has no pin.
    const pinned = !noPins && !p.personalSpace
    return (
      <div key={p.id} {...ROW} className={`group relative flex items-center ${inPanel ? 'rounded-lg' : ''} ${here ? ROW_CHOSEN : ROW_ITEM}`}>
        <Link
          to={hrefOf(p)}
          onClick={onChoose}
          aria-current={here ? 'page' : undefined}
          title={p.closedAt ? `${p.name} · Closed` : p.name}
          className={`flex min-w-0 flex-1 items-center gap-2 ${pad} ${inPanel && noPins ? 'py-2.5' : 'py-1.5'} text-body ${pinned ? ROW_PIN_ROOM[inPanel ? 'panel' : 'switcher'] : ''} ${inPanel ? 'rounded-lg' : ''} ${FOCUS_RING_INSET} ${p.closedAt ? 'text-text-muted' : ''}`}
        >
          <PlaceAvatar kind="project" id={p.personalSpace ? YOUR_SPACE_MARK : p.id} name={p.name} size="sm" />
          <span className="min-w-0 flex-auto truncate">{p.name}</span>
          {p.closedAt && <span className="shrink-0 text-small text-text-muted">Closed</span>}
        </Link>
        {pinned && <RowPin kind="PROJECT" itemId={p.id} name={p.name} inPanel={inPanel} />}
      </div>
    )
  }
  const group = (heading: string, rows: ProjectChoice[], foot?: ReactNode) => (rows.length > 0 || foot) && (
    <section aria-label={heading} className="py-1">
      <h3 className={`${pad} pt-1 pb-0.5 text-micro font-medium uppercase tracking-wide text-text-muted`}>{heading}</h3>
      {rows.map(row)}
      {foot}
    </section>
  )
  const say = (words: string, testId?: string) => <p data-testid={testId} className={`${pad} py-2 text-small text-text-muted`}>{words}</p>

  const list = (body: ReactNode) => <div data-testid="row-list" {...keepFocus} className="outline-none">{body}</div>
  if (search.trim()) {
    const found = findProjects(projects, search)
    return list(found.length ? group('Projects', found) || null : say('No project matches.'))
  }
  const { pinned, recent, yours: all } = projectGroups(projects, pins, opened.ids, opened.failed), yours = noFallback ? [] : all
  if (!pinned.length && !recent.length && !yours.length && !opened.line) return opened.ids === null ? list(null) : list(say('Projects you pin or open show here.', 'panel-hint'))
  return list(<>{group('Pinned', pinned)}{group('Recent', recent, opened.line ? <div className={`${pad} py-1.5`}>{opened.line}</div> : undefined)}{group('Your projects', yours)}</>)
}
