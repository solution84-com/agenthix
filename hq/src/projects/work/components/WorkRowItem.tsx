import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ConnectedAgentAvatar, RunAvatar, WaitsForMark } from '@agenthix/ui/tasks'
import { FOCUS_RING_INSET, StatePill } from '@agenthix/ui/primitives'
import { AuthedPersonAvatar } from '../../../people/AuthedPersonAvatar'
import { AuthedAgentAvatar } from '../../../shared/components/AuthedAgentAvatar'
import { RiskPill } from '../../planning/components/marks'
import { dayWords } from '../../place/overview/overviewWords'
import type { WorkRow } from '../workTypes'
import { doingWords, lateWords, ringOf, whoHas } from './workWords'

/** Where a task opens, from the page it is listed on. */
export type OpensAt = (row: Pick<WorkRow, 'key'>) => string

function Mark({ r }: { r: WorkRow }) {
  if (r.agent) return <RunAvatar name={r.agent.name} state={ringOf(r)}><AuthedAgentAvatar name={r.agent.name} avatarUrl={r.agent.avatarUrl} size="sm" /></RunAvatar>
  if (r.connected) return <ConnectedAgentAvatar agent={r.connected} />
  return <span className="m-[3px] inline-flex shrink-0"><AuthedPersonAvatar person={r.owner} size="sm" /></span>
}

/**
 * A task as Home and the Overview list it: who has it, ringed with its run, then what is happening to it, whom it waits
 * for and how far what is under it is; at the right what is wrong with it. Beneath it, those In progress that are part
 * of it, each with who has it (H10). `dated`: its date is said, where its place in the list doesn't.
 */
export function WorkRowItem({ r, now, today, opensAt, project = false, dated = false }: { r: WorkRow; now: Date; today: string; opensAt: OpensAt; project?: boolean; dated?: boolean }) {
  const waits = r.waitsFor ? <WaitsForMark waitsFor={r.waitsFor} className="text-small" /> : null
  const facts: ReactNode[] = [
    project ? r.project.name : null, whoHas(r), waits ?? doingWords(r, now),
    r.subtasks && `${r.subtasks.done} of ${r.subtasks.total} done`,
    dated && r.due && r.lateDays === 0 ? `Due ${dayWords(r.due, today)}` : null,
  ].filter(Boolean)
  const strong = r.waitsFor?.you || r.doing === 'failed' || (r.doing === 'needsYou' && r.mine)
  return (
    <li className="border-t border-border-subtle" data-late={r.lateDays > 0 || undefined}>
      <Link to={opensAt(r)} className={`flex min-h-13 items-center gap-x-2.5 gap-y-1 px-4 py-2 max-sm:flex-wrap hover:bg-surface-hover active:bg-surface-pressed ${FOCUS_RING_INSET}`}>
        <Mark r={r} />
        <span className="min-w-0 flex-1">
          <span className={`block text-body wrap-anywhere ${r.state === 'DONE' ? 'text-text-secondary' : 'text-text-primary'}`}>{r.title}</span>
          <span className="flex min-w-0 flex-wrap items-baseline text-small text-text-muted">
            {facts.map((f, i) => <span key={i} className={`max-w-full ${strong && i === facts.indexOf(waits ?? doingWords(r, now)) ? 'font-medium text-text-primary' : ''}`}>{f}{i < facts.length - 1 && <span aria-hidden className="whitespace-pre font-normal text-text-muted"> · </span>}</span>)}
          </span>
        </span>
        <span className="flex shrink-0 gap-1 empty:hidden max-sm:w-full max-sm:flex-wrap max-sm:pl-10">
          {r.notInSprint && <StatePill>Not in this sprint</StatePill>}
          {r.atRisk && r.lateDays === 0 && <RiskPill why={r.atRisk} />}
          {r.lateDays > 0 && <StatePill tone="warning">{lateWords(r.lateDays)}</StatePill>}
        </span>
      </Link>
      {r.beneath.length > 0 && (
        <ul aria-label={`In progress in ${r.title}`} className="ml-7 border-l border-border-subtle">
          {r.beneath.map(b => <WorkRowItem key={b.id} r={b} now={now} today={today} opensAt={opensAt} dated={dated} />)}
        </ul>
      )}
    </li>
  )
}
