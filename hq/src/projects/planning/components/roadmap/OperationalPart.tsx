import { Link } from 'react-router'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { TaskStatusPill } from '@agenthix/ui/tasks'
import type { OperationalLane, OperationalTask } from '../../operationalLane'
import { ageWords, laneWords, OPERATIONAL_WORK, showAllWords } from '../../roadmapWords'
import { operationalHref, taskHref } from '../links'
import { RiskPill } from '../marks'
import { Foldable, HEAD, UNDER, type AddsHere, type CardMoves } from './RoadmapSections'

/** Where everything operational is listed, at Done where nothing else is left to show. */
export interface LaneAt { projectKey?: string; from?: readonly string[] }
export const laneHref = (lane: OperationalLane, at: LaneAt): string => operationalHref({ ...at, tab: lane.open === 0 ? 'done' : 'open' })

function LaneRow({ task: t, now }: { task: OperationalTask; now: Date }) {
  return (
    <li className="flex items-center gap-x-4 gap-y-1 py-2 max-sm:flex-wrap">
      <span className="flex min-w-0 flex-1 items-baseline gap-3 max-sm:basis-full">
        <span className="w-20 shrink-0 text-small text-text-muted max-sm:w-auto">{t.key}</span>
        <Link to={taskHref(t.key)} title={t.title} className={`min-w-0 truncate rounded text-body text-text-primary hover:underline max-sm:whitespace-normal ${FOCUS_RING}`}>{t.title}</Link>
      </span>
      {t.atRisk && <RiskPill why={t.atRisk} />}
      {t.progress && <span className="shrink-0 text-small tabular-nums text-text-secondary">{t.progress.done} of {t.progress.total}<span className="sr-only"> subtasks done</span></span>}
      <span className="flex w-28 shrink-0 max-sm:w-auto"><TaskStatusPill name={t.status} state={t.state} /></span>
      <span className="w-20 shrink-0 text-right text-small tabular-nums text-text-secondary max-sm:ml-auto max-sm:w-auto">{ageWords(t.since, now)}</span>
    </li>
  )
}

/**
 * Operational work on the roadmap: a few of the open, so it never outgrows the milestones however much there is, and the way
 * to the rest. It has no bar, since it is never finished. `titled`: whether its heading is a group's own.
 */
export function OperationalPart({ lane, at, titled, adds, moves }: { lane: OperationalLane; at: LaneAt; titled: boolean; adds?: AddsHere; moves?: CardMoves }) {
  const now = new Date(), more = showAllWords(lane)
  const Title = titled ? 'h2' : 'h3'
  return (
    <Foldable
      name={OPERATIONAL_WORK} adds={adds}
      onDropTask={moves && ((taskId) => { const card = moves.cardOf(taskId); if (card) moves.makeOperational(card) })}
      head={(fold, add) => (
        <header className={HEAD}>
          {fold}
          <Title className={`font-medium text-text-primary ${titled ? 'text-h3' : 'text-body'}`}>{OPERATIONAL_WORK}</Title>
          {add}
          <span className="ml-auto text-small tabular-nums text-text-secondary max-sm:col-span-2 max-sm:col-start-2 max-sm:ml-0">{laneWords(lane, now)}</span>
        </header>
      )}
    >
      <div className={UNDER}>
        {lane.rows.length > 0 && <ul aria-label={OPERATIONAL_WORK} className="divide-y divide-border-subtle">{lane.rows.map(t => <LaneRow key={t.id} task={t} now={now} />)}</ul>}
        {more && <p className="py-1.5"><Link to={laneHref(lane, at)} className={`inline-flex items-center rounded text-small text-link hover:underline max-sm:min-h-11 ${FOCUS_RING}`}>{more}</Link></p>}
      </div>
    </Foldable>
  )
}
