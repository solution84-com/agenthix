import type { ElementType, MouseEvent } from 'react'
import { PlaceAvatar } from '../primitives/PlaceAvatar'
import { Button } from '../primitives/Button'
import { CARD_CLICKABLE_IN_GROUP, FOCUS_RING } from '../primitives/controlStyles'

/** What is going on in a project: how many of its tasks need you, are running, and are open. */
export interface ProjectCardCounts {
  needsYou: number
  running: number
  open: number
}

export interface ProjectCardData {
  id: string
  name: string
  /** At most two lines on the card, cut with …; nothing when there is none, the card keeping its height. */
  description?: string | null
  /** The state line; absent while it is being read. */
  counts?: ProjectCardCounts | null
  /** An open project the person has not joined: the card's button is *Join*. */
  notJoined?: boolean
  /** Joins it; the card shows *Join* only with this. */
  onJoin?: () => void
  joining?: boolean
  /** What else is known of it, on one line: its dates, who can find it, whether you're in it (spaces screens N13). */
  facts?: readonly string[]
  /** A further press of the card's, at its foot beside Join (an org admin's Move); `name` is its accessible name. */
  action?: ProjectCardAction
}

export interface ProjectCardAction {
  label: string
  name?: string
  onPress: () => void
}

export interface ProjectCardProps {
  project: ProjectCardData
  /** Makes the whole card a link via the wrapper element (e.g. react-router's `Link`). */
  as?: ElementType
  /** Forwarded to the wrapper element (e.g. a `to` prop for react-router Link). */
  [key: string]: unknown
}

/** The state line's parts in their fixed order, each only when it counts something: *2 need you · 1 running · 6 open*. */
export function projectCountParts(counts: ProjectCardCounts): Array<{ text: string; needsYou: boolean }> {
  const parts: Array<{ text: string; needsYou: boolean }> = []
  if (counts.needsYou > 0) parts.push({ text: `${counts.needsYou} need${counts.needsYou === 1 ? 's' : ''} you`, needsYou: true })
  if (counts.running > 0) parts.push({ text: `${counts.running} running`, needsYou: false })
  if (counts.open > 0) parts.push({ text: `${counts.open} open`, needsYou: false })
  return parts
}

/**
 * *2 need you · 1 running · 6 open*, or *No open tasks*: never a bare "Nothing open", which reads as being about who can
 * open the project, beside the access words' "Open to the organisation".
 */
export function ProjectCountsLine({ counts }: { counts: ProjectCardCounts | null | undefined }) {
  if (!counts) return <span data-testid="project-state" className="text-text-muted">…</span>
  const parts = projectCountParts(counts)
  return (
    <span data-testid="project-state" className="text-text-secondary">
      {parts.length === 0 ? <span className="text-text-muted">No open tasks</span> : parts.map((p, i) => (
        <span key={p.text}>
          {i > 0 && ' · '}
          <span className={p.needsYou ? 'font-medium text-warning' : undefined}>{p.text}</span>
        </span>
      ))}
    </span>
  )
}

/** Inside the card's link: a press does its own thing, and does not open the card. */
const inCard = (run: () => void) => (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); run() }

/** The card's buttons, one size: small on the card, 44 px tall on a phone's row. */
function CardButtons({ project, tall }: { project: ProjectCardData; tall: boolean }) {
  const join = project.notJoined && project.onJoin ? project.onJoin : null
  const { action } = project
  if (!join && !action) return null
  const size = tall ? 'min-h-11' : ''
  return (
    <span className="flex shrink-0 items-center gap-2">
      {join && (
        <Button type="button" variant="secondary" size="sm" className={size} disabled={project.joining} onClick={inCard(join)}>
          {project.joining ? 'Joining…' : 'Join'}
        </Button>
      )}
      {action && (
        <Button type="button" variant="secondary" size="sm" className={size} aria-label={action.name} onClick={inCard(action.onPress)}>
          {action.label}
        </Button>
      )}
    </span>
  )
}

/** Its facts, wrapped rather than cut, so a narrow card still says its dates and who can find it (N13). */
function FactsLine({ facts }: { facts?: readonly string[] }) {
  if (!facts?.length) return null
  return <div data-testid="project-facts" className="break-words text-small text-text-muted">{facts.join(' · ')}</div>
}

/**
 * A project wherever a list of projects shows it as a card: the Projects screen, a space's Projects, a product's. Every
 * card is the same height: the name on one line, the description held to two (nothing when there is none), its facts
 * (wrapped, never cut), and the state line and the buttons at the foot; with a further press (`action`) the buttons
 * have a row of their own under the state line. A member's card ends in a chevron, no word: the whole card opens the
 * project. Below `md` it is a compact row.
 */
export function ProjectCard({ project, as: Wrapper = 'div', ...rest }: ProjectCardProps) {
  const buttons = <CardButtons project={project} tall={false} />
  const rowButtons = <CardButtons project={project} tall />
  const description = project.description?.trim()
  return (
    <Wrapper {...rest} className={`group block h-full min-w-0 rounded-2xl ${FOCUS_RING}`}>
      <div
        data-testid="project-card"
        className={`hidden h-full flex-col rounded-2xl border bg-card p-4 md:flex ${CARD_CLICKABLE_IN_GROUP}`}
      >
        <PlaceAvatar kind="project" id={project.id} name={project.name} size="lg" />
        <div className="mt-2 truncate text-h3 font-medium text-text-primary">{project.name}</div>
        <p className="mt-0.5 line-clamp-2 min-h-[2lh] text-small text-text-muted">{description}</p>
        {project.facts?.length ? <div className="mt-1"><FactsLine facts={project.facts} /></div> : null}
        <div className="mt-auto space-y-2 border-t border-border-subtle pt-2.5 text-small">
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate"><ProjectCountsLine counts={project.counts} /></span>
            {project.notJoined
              ? (project.action ? null : buttons)
              : <span data-testid="project-card-opens" aria-hidden className="shrink-0 text-body text-text-muted">›</span>}
          </div>
          {/* A further press (an org admin's Move) puts the buttons on a row of their own, so the state line keeps its room. */}
          {project.action && <div data-testid="project-card-actions">{buttons}</div>}
        </div>
      </div>

      <div data-testid="project-card-row" className="flex items-center gap-3 rounded-lg px-1 py-2 ring-inset hover:ring-1 hover:ring-border-strong md:hidden">
        <span className="shrink-0"><PlaceAvatar kind="project" id={project.id} name={project.name} size="lg" /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-body font-medium text-text-primary">{project.name}</div>
          <div className="truncate text-small"><ProjectCountsLine counts={project.counts} /></div>
          <FactsLine facts={project.facts} />
        </div>
        {rowButtons}
      </div>
    </Wrapper>
  )
}
