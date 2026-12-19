import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'
import { CARD_CHOSEN, CARD_CLICKABLE, FOCUS_RING, StatePill } from '@agenthix/ui/primitives'
import { TaskStatusPill, TaskTypePill } from '@agenthix/ui/tasks'
import { taskHref } from '../links'
import type { PlanCard } from '../../planCards'
import type { MilestoneTotal } from '../../progress'
import type { RoadmapCard as Card } from '../../roadmapTypes'
import { UNGROUPED, ungroupedWords } from '../../roadmapWords'
import { ProgressBar, RiskPill } from '../marks'
import { CARD_H, CARD_H_IN_CARDS, CARD_W } from './flowGeometry'

/** What a dragged card carries: its task's id. A type of its own, so nothing else dropped here is taken for one. */
export const DRAGGED = 'application/x-agenthix-task'

/** A card's rows (RD4): its title; its type, key and At risk; its own status and its products, and its count and bar where it has subtasks. `children`: a line beneath. */
export function CardRows({ card: c, from, children }: { card: PlanCard; /** Where it is from, for a pointer resting on it. */ from?: string; children?: ReactNode }) {
  return (
    <>
      <span title={from ? `${c.title}\n${from}` : c.title} className="truncate text-body font-medium text-text-primary">{c.title}</span>
      <span className="flex h-5 min-w-0 items-center gap-1.5 text-small text-text-muted">
        <span className="flex min-w-0 truncate"><TaskTypePill name={c.type.name} kind={c.type.kind} /></span>
        <span className="shrink-0">{c.key}</span>
        {c.atRisk && <span className="ml-auto flex"><RiskPill why={c.atRisk} /></span>}
      </span>
      <span className="flex items-center justify-between gap-2 text-micro text-text-secondary">
        <span className="flex min-w-0 items-center gap-1.5"><TaskStatusPill name={c.status} state={c.state} />{c.products?.length ? <span className="min-w-0 truncate text-text-muted">{c.products.map(p => p.name).join(', ')}</span> : null}</span>
        {c.progress && <span className="shrink-0 tabular-nums">{c.progress.done} of {c.progress.total}<span className="sr-only"> done</span></span>}
      </span>
      {c.progress && <ProgressBar {...c.progress} />}
      {children}
    </>
  )
}

/** The one thing a dashed edge means on the roadmap: it is from another milestone, or on none (RD8b). */
export const DASHED = 'border-2 border-dashed border-text-muted'
/** Drawn as a small stack: it stands for several. */
export const STACK = 'rounded-lg border border-border-strong bg-card shadow-[4px_4px_0_-1px_var(--color-surface-2),4px_4px_0_0_var(--color-border-strong)]'

/** What a stack says under its name: what is in it, how many are at risk, and how many are done over a bar. */
export function StackRows({ said, count }: { said: string; count: { done: number; total: number; atRisk?: number } }) {
  return (
    <>
      <span className="flex h-5 items-center gap-1.5 text-small text-text-muted">
        <span className="truncate">{said}</span>
        {!!count.atRisk && <span className="ml-auto flex shrink-0"><StatePill tone="warning">{count.atRisk} at risk</StatePill></span>}
      </span>
      <span className="flex justify-end text-micro tabular-nums text-text-secondary">{count.done} of {count.total}<span className="sr-only"> done</span></span>
      <ProgressBar {...count} />
    </>
  )
}

/**
 * A milestone's tasks in no epic or initiative, as one last card (RD4a). It is no task: it is drawn as a stack, it has no
 * type, key or status, and it isn't dragged. It opens the list of them: on the milestone's page, or a page of its own for those with none.
 */
export function UngroupedCard({ count, href, inFlow = false }: { count: MilestoneTotal; href: string; inFlow?: boolean }) {
  return (
    <Link
      to={href} data-testid="ungrouped-card" draggable={false} style={{ '--card-w': `${CARD_W}px`, height: inFlow ? CARD_H : CARD_H_IN_CARDS } as CSSProperties}
      className={`flex w-(--card-w) flex-col gap-1 px-3 py-2 hover:bg-surface-hover ${inFlow ? '' : 'max-sm:w-full'} ${STACK} ${FOCUS_RING}`}
    >
      <span className="truncate text-body font-medium text-text-primary">{UNGROUPED}</span>
      <StackRows said={ungroupedWords(count.total)} count={count} />
    </Link>
  )
}

/** One card, dragged to another milestone by someone who plans its project (RD6), where `drags`. `moving`: its change is on its way. */
export function RoadmapCard({ card: c, moving = false, drags = false, fresh = false }: { card: Card; /** Just made here. */ fresh?: boolean; moving?: boolean; drags?: boolean }) {
  return (
    <Link
      to={taskHref(c.key)} draggable={drags && c.mayPlan} aria-busy={moving || undefined}
      onDragStart={(e) => {
        // A link's own address would drop as text elsewhere; here only the task goes.
        e.dataTransfer.clearData()
        e.dataTransfer.setData(DRAGGED, c.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      style={{ '--card-w': `${CARD_W}px`, height: CARD_H_IN_CARDS } as CSSProperties}
      className={`flex w-(--card-w) flex-col gap-1 rounded-lg border bg-card px-3 py-2 max-sm:w-full ${moving ? 'opacity-40' : ''} ${fresh ? CARD_CHOSEN : ''} ${CARD_CLICKABLE}`}
    >
      <CardRows card={c} />
    </Link>
  )
}
