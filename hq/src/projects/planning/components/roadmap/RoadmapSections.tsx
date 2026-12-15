import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { milestoneHref } from '../links'
import type { RoadmapSection } from '../../roadmapRead'
import { noCardsWords, partWords, sectionMeta } from '../../roadmapWords'
import { CountBar } from '../marks'
import { MilestoneOutOfSight } from '../task/OutOfSight'
import { DRAGGED, RoadmapCard } from './RoadmapCard'

/** Putting a dragged card on another milestone, and which one is on its way. */
export interface CardMoves {
  moving: ReadonlySet<string>
  move: (taskId: string, milestoneId: string) => void
}

/** A milestone's heading, folding what is under it (RD3): its name, date and whose it is; how much of it is done. */
function SectionHead({ section: s, only, open, onToggle }: { section: RoadmapSection; only?: string; open: boolean; onToggle: () => void }) {
  const m = s.milestone
  const name = `min-w-0 break-words text-h3 font-medium ${m.releasedAt ? 'text-text-secondary' : 'text-text-primary'}`
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:gap-x-1">
      <button
        type="button" onClick={onToggle} aria-expanded={open} aria-label={`${open ? 'Fold' : 'Open'} ${m.name}`}
        className={`flex items-center justify-center rounded p-0.5 text-text-muted hover:text-text-primary max-sm:-my-2 max-sm:-ml-3 max-sm:size-11 ${FOCUS_RING}`}
      >
        {open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
      </button>
      <h2 className={name}>
        {m.key ? <Link to={milestoneHref(m.key)} className={`rounded hover:underline ${FOCUS_RING}`}>{m.name}</Link> : m.name}
      </h2>
      <p className="text-small text-text-secondary max-sm:col-start-2">
        {sectionMeta(s, only)}
        {s.unseen > 0 && m.id && <>{' · '}<MilestoneOutOfSight milestone={{ id: m.id, name: m.name }} count={s.unseen} released={!!m.releasedAt} /></>}
      </p>
      {s.progress.total > 0 && <span className="ml-auto w-40 max-sm:col-start-2 max-sm:ml-0"><CountBar {...s.progress} part={partWords(s, only)} /></span>}
    </header>
  )
}

/** A milestone and what is under it, folded at first once released. `onDropTask`: it takes cards dragged to it. */
export function RoadmapSectionFrame({ section: s, only, children, onDropTask }: {
  section: RoadmapSection
  only?: string
  children: ReactNode
  onDropTask?: (taskId: string) => void
}) {
  const [open, setOpen] = useState(!s.milestone.releasedAt)
  const [over, setOver] = useState(false)
  return (
    <section
      aria-label={s.milestone.name} data-testid="roadmap-section" className={`rounded-xl ${over ? 'bg-selected' : ''}`}
      onDragOver={(e) => {
        if (!onDropTask || !e.dataTransfer.types.includes(DRAGGED)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setOver(true)
      }}
      // Going over a card inside it isn't leaving it.
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
      onDrop={(e) => {
        setOver(false)
        const taskId = e.dataTransfer.getData(DRAGGED)
        if (!taskId || !onDropTask) return
        e.preventDefault()
        onDropTask(taskId)
      }}
    >
      <SectionHead section={s} only={only} open={open} onToggle={() => setOpen(!open)} />
      {open && children}
    </section>
  )
}

export const NoCards = ({ section }: { section: RoadmapSection }) =>
  <p className="py-2 pl-7 text-small text-text-muted max-sm:pl-0">{noCardsWords(section)}</p>

/** Cards beside each other, as many as fit; one to a row on a phone. With `moves`, they may be dragged. */
export function CardGrid({ label, cards, moves }: { label: string; cards: readonly RoadmapSection['cards'][number][]; moves?: CardMoves }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-3 py-2 pl-7 max-sm:pl-0">
      {cards.map(c => <li key={c.id} className="max-sm:w-full"><RoadmapCard card={c} drags={!!moves} moving={moves?.moving.has(c.id)} /></li>)}
    </ul>
  )
}

export function CardSection({ section: s, only, moves }: { section: RoadmapSection; only?: string; moves: CardMoves }) {
  const { id, releasedAt } = s.milestone
  // One the person can't open, and one released, take nothing.
  const drop = id && !releasedAt ? (taskId: string) => { if (!s.cards.some(c => c.id === taskId)) moves.move(taskId, id) } : undefined
  return (
    <RoadmapSectionFrame section={s} only={only} onDropTask={drop}>
      {s.cards.length > 0
        ? <CardGrid label={`What is in ${s.milestone.name}`} cards={s.cards} moves={moves} />
        : <NoCards section={s} />}
    </RoadmapSectionFrame>
  )
}
