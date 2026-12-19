import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { BUTTON_SECONDARY, FOCUS_RING, Tooltip } from '@agenthix/ui/primitives'
import { milestonePageHref, ungroupedHref } from '../links'
import type { NoneShown, RoadmapCard as Card, RoadmapSection } from '../../roadmapTypes'
import type { MilestoneTotal } from '../../progress'
import { hiddenWords, nothingWords, OPERATIONAL_WORK, sectionMeta, splitWords, unseenTasksWords } from '../../roadmapWords'
import { CountBar } from '../marks'
import type { AddTo } from '../task/addTo'
import { MilestoneOutOfSight } from '../task/OutOfSight'
import { QuickAdd } from '../task/QuickAdd'
import { DRAGGED, RoadmapCard, UngroupedCard } from './RoadmapCard'

/** Putting a dragged card on another milestone, or on none (null), and which one is on its way. */
export interface CardMoves {
  moving: ReadonlySet<string>
  move: (card: Card, milestoneId: string | null) => void
  makeOperational: (card: Card) => void
  /** A card of the roadmap by its id, as it was dropped. */
  cardOf: (taskId: string) => Card | undefined
}

/** Adding to a part of the roadmap from its head (RD7a): for whoever could add there, else there is none. */
export interface AddsHere { to: AddTo; onMade: (id: string) => void }

/** The indent of everything under a heading, so cards, flows and lines begin at one edge. */
export const UNDER = 'pl-7 max-sm:pl-0'

function Fold({ name, open, onToggle }: { name: string; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button" onClick={onToggle} aria-expanded={open} aria-label={`${open ? 'Fold' : 'Open'} ${name}`}
      className={`flex items-center justify-center rounded p-0.5 text-text-muted hover:text-text-primary max-sm:-my-2 max-sm:-ml-3 max-sm:size-11 ${FOCUS_RING}`}
    >
      {open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
    </button>
  )
}

export const HEAD = 'flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)_auto] max-sm:gap-x-1'

/** A milestone's heading, folding what is under it (RD3): its name, key and date, and whose it is where nothing above says so; how far it is. */
function SectionHead({ section: s, saysProject, fold, add }: { section: RoadmapSection; saysProject: boolean; fold: ReactNode; add: ReactNode }) {
  const m = s.milestone, href = milestonePageHref(m)
  return (
    <header className={HEAD}>
      {fold}
      <h3 className={`min-w-0 break-words text-body font-medium ${m.released ? 'text-text-secondary' : 'text-text-primary'}`}>
        {href ? <Link to={href} className={`rounded hover:underline ${FOCUS_RING}`}>{m.name}</Link> : m.name}
      </h3>
      <p className="text-small text-text-secondary max-sm:col-span-2 max-sm:col-start-2">
        {sectionMeta(m, saysProject)}
        {s.unseen > 0 && <>{' · '}{m.id ? <MilestoneOutOfSight milestone={{ id: m.id, name: m.name }} count={s.unseen} released={m.released} /> : unseenTasksWords(s.unseen)}</>}
      </p>
      {add}
      {s.total.total > 0 && (
        <span className="ml-auto flex items-start gap-3 max-sm:col-span-2 max-sm:col-start-2 max-sm:ml-0 max-sm:flex-col max-sm:items-start max-sm:gap-1">
          {s.split && <span className="text-micro tabular-nums text-text-muted">{splitWords(s)}</span>}
          <span className="block w-40"><CountBar {...s.total} /></span>
        </span>
      )}
    </header>
  )
}

function NoMilestoneHead({ none, titled, fold, add }: { none: NoneShown; titled?: boolean; fold: ReactNode; add: ReactNode }) {
  return (
    <header className={HEAD}>
      {fold}
      {titled ? <h2 className="text-h3 font-medium text-text-primary">{NO_MILESTONE}</h2> : <h3 className="text-body font-medium text-text-primary">{NO_MILESTONE}</h3>}
      {add}
      {none.total.total > 0 && <span className="ml-auto block w-40 max-sm:col-span-2 max-sm:col-start-2 max-sm:ml-0"><CountBar {...none.total} /></span>}
    </header>
  )
}

export function AddButton({ name, pressed, onPress }: { name: string; pressed: boolean; onPress: () => void }) {
  const words = name === NO_MILESTONE ? 'Add an epic with no milestone' : name === OPERATIONAL_WORK ? 'Add an operational task' : `Add to ${name}`
  return (
    <Tooltip label={words} side="top">
      <button
        type="button" aria-label={words} aria-expanded={pressed} onClick={onPress}
        className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md max-sm:relative max-sm:col-start-3 max-sm:row-start-1 max-sm:after:absolute max-sm:after:-inset-2 ${BUTTON_SECONDARY}`}
      >
        <Plus size={14} aria-hidden />
      </button>
    </Tooltip>
  )
}
export const NO_MILESTONE = 'No milestone'

/** A part of the roadmap that folds and, with `onDropTask`, takes cards dragged to it. */
export function Foldable({ name, startsOpen = true, head, adds, onDropTask, children }: {
  name: string
  startsOpen?: boolean
  head: (fold: ReactNode, add: ReactNode) => ReactNode
  adds?: AddsHere
  onDropTask?: (taskId: string) => void
  children: ReactNode
}) {
  const [open, setOpen] = useState(startsOpen)
  const [over, setOver] = useState(false)
  const [adding, setAdding] = useState(false)
  // What someone is adding stays though they could no longer add here: hq says why when they press.
  const [holding, setHolding] = useState<AddsHere | null>(null)
  const box = adding ? adds ?? holding : holding
  return (
    <section
      aria-label={name} data-testid="roadmap-section" className={`rounded-xl ${over ? 'bg-selected' : ''}`}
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
      {head(<Fold name={name} open={open} onToggle={() => setOpen(!open)} />, adds && <AddButton name={name} pressed={adding} onPress={() => { setAdding(!adding); setOpen(true) }} />)}
      {open && box && (
        <div className={`py-1.5 ${UNDER}`}>
          <QuickAdd to={box.to} inUseAtFirst onHolds={holds => setHolding(holds ? box : null)} onMade={(id) => { if (id) box.onMade(id) }} onLeave={() => setAdding(false)} />
        </div>
      )}
      {open && children}
    </section>
  )
}

/** The tasks in no card, a milestone's or those with none, and the page that lists them. */
export interface Ungrouped { count: MilestoneTotal; href: string }
export const ungroupedOf = (s: RoadmapSection): Ungrouped | null => (s.ungrouped.total > 0 ? { count: s.ungrouped, href: ungroupedHref(s.milestone) } : null)

/** Cards beside each other, as many as fit; one to a row on a phone. */
export function CardGrid({ label, cards, moves, fresh = [], ungrouped }: { label: string; cards: readonly Card[]; moves: CardMoves; /** Those just made here, by id. */ fresh?: readonly string[]; ungrouped?: Ungrouped | null }) {
  return (
    <ul aria-label={label} className={`flex flex-wrap gap-3 py-2 ${UNDER}`}>
      {cards.map(c => <li key={c.id} className="max-sm:w-full"><RoadmapCard card={c} drags fresh={fresh.includes(c.id)} moving={moves.moving.has(c.id)} /></li>)}
      {ungrouped && <li className="max-sm:w-full"><UngroupedCard {...ungrouped} /></li>}
    </ul>
  )
}

/** What is said under the cards: what the filters hide (RD5b), and that there is nothing. */
function Lines({ section: s }: { section: RoadmapSection }) {
  const nothing = nothingWords(s)
  if (!nothing && s.hidden === 0) return null
  return (
    <div className={`flex flex-wrap items-center gap-x-5 gap-y-1 py-1.5 ${UNDER}`}>
      {s.hidden > 0 && <span className="text-small text-text-muted">{hiddenWords(s.hidden)}</span>}
      {nothing && <span className="text-small text-text-muted">{nothing}</span>}
    </div>
  )
}

/** A milestone, folded at first once released. */
export function MilestoneSection({ section: s, saysProject, moves, adds, drawn }: { section: RoadmapSection; saysProject: boolean; moves?: CardMoves; adds?: AddsHere; drawn: ReactNode }) {
  const { id, released, name } = s.milestone
  // One the person can't open, and one released, take nothing.
  const drop = moves && id && !released ? (taskId: string) => {
    const card = moves.cardOf(taskId)
    if (card && !s.cards.some(c => c.id === taskId)) moves.move(card, id)
  } : undefined
  return (
    <Foldable name={name} startsOpen={!released} onDropTask={drop} adds={adds} head={(fold, add) => <SectionHead section={s} saysProject={saysProject} fold={fold} add={add} />}>
      {drawn}
      <Lines section={s} />
    </Foldable>
  )
}

/** What has no milestone (RD2a), with how far all of it is. `titled`: whether the group's own heading says it. */
export function NoMilestone({ none, titled, moves, adds, drawn }: { none: NoneShown; titled?: boolean; moves?: CardMoves; adds?: AddsHere; drawn: ReactNode }) {
  const drop = moves ? (taskId: string) => {
    const card = moves.cardOf(taskId)
    if (card && !none.cards.some(c => c.id === taskId)) moves.move(card, null)
  } : undefined
  return (
    <Foldable
      name={NO_MILESTONE} onDropTask={drop} adds={adds}
      head={(fold, add) => <NoMilestoneHead none={none} titled={titled} fold={fold} add={add} />}
    >
      {drawn}
      {none.hidden > 0 && <p className={`py-1.5 text-small text-text-muted ${UNDER}`}>{hiddenWords(none.hidden)}</p>}
    </Foldable>
  )
}
