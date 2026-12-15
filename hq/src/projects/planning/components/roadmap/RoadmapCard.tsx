import { Link } from 'react-router'
import { CARD_CLICKABLE } from '@agenthix/ui/primitives'
import { TaskTypePill } from '@agenthix/ui/tasks'
import { taskHref } from '../links'
import type { PlanCard } from '../../planCards'
import { ProgressBar, RiskPill } from '../marks'

/** What a dragged card carries: its task's id. A type of its own, so nothing else dropped here is taken for one. */
export const DRAGGED = 'application/x-agenthix-task'

/** A card's rows (RD4): its title; its type, key and At risk; its own status, and its count and bar where it has subtasks. */
export function CardRows({ card: c }: { card: PlanCard }) {
  return (
    <>
      <span title={c.title} className="truncate text-body font-medium text-text-primary">{c.title}</span>
      <span className="flex h-5 min-w-0 items-center gap-1.5 text-small text-text-muted">
        <span className="flex min-w-0 truncate"><TaskTypePill name={c.type.name} kind={c.type.kind} /></span>
        <span className="shrink-0">{c.key}</span>
        {c.atRisk && <span className="ml-auto flex"><RiskPill why={c.atRisk} /></span>}
      </span>
      <span className="flex justify-between gap-2 text-micro text-text-secondary">
        <span className="min-w-0 truncate">{c.status}</span>
        {c.progress && <span className="shrink-0 tabular-nums">{c.progress.done} of {c.progress.total}<span className="sr-only"> done</span></span>}
      </span>
      {c.progress && <ProgressBar {...c.progress} />}
    </>
  )
}

/** One card, dragged to another milestone by someone who plans its project (RD6), where `drags`. `moving`: its change is on its way. */
export function RoadmapCard({ card: c, moving = false, drags = false }: { card: PlanCard; moving?: boolean; drags?: boolean }) {
  return (
    <Link
      to={taskHref(c.key)} draggable={drags && c.mayPlan} aria-busy={moving || undefined}
      onDragStart={(e) => {
        // A link's own address would drop as text elsewhere; here only the task goes.
        e.dataTransfer.clearData()
        e.dataTransfer.setData(DRAGGED, c.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      className={`flex w-64 flex-col gap-1.5 rounded-lg border bg-card px-3 py-2.5 max-sm:w-full ${moving ? 'opacity-40' : ''} ${CARD_CLICKABLE}`}
    >
      <CardRows card={c} />
    </Link>
  )
}
