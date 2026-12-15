import { useId, useState } from 'react'
import { Link } from 'react-router'
import { getTimelineRows, useQuery } from 'wasp/client/operations'
import { Button, FOCUS_RING_INSET } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { NoDate, shortDates, TaskBar, TimelineBand, TimelineOpener, TimelineRow, useCovered, useTimeline, type TimelineTaskData } from '@agenthix/ui/timeline'
import { TaskTypePill } from '@agenthix/ui/tasks'
import { taskHref } from '../links'
import { spanOf, type RowDates } from '../../rowDates'
import type { PlanCard } from '../../planCards'
import { unseenTasksWords } from '../../roadmapWords'
import type { TimelineRows, TimelineRowsArgs } from '../../timelineRows'
import { RiskPill } from '../marks'
import { useLivePlan } from '../useLivePlan'
import { useAddHere } from './AddHere'
import { useTimelineHow } from './timelineHow'

type Dated = PlanCard & { dates?: RowDates }
const NO_DATES: RowDates = { start: null, beneath: null }
const barOf = ({ id, title, state, due, dates = NO_DATES }: Dated): TimelineTaskData => ({ id, title, state, due, start: dates.start, beneath: dates.beneath })
const daysOf = ({ due, dates = NO_DATES }: Dated) => {
  const own = [dates.start, due].filter((d): d is string => d !== null)
  return spanOf([...own.map(d => ({ from: d, to: d })), dates.beneath])
}

const TONE = { late: 'text-danger', own: 'text-text-secondary', beneath: 'text-text-muted' }

/**
 * A task's row (RD19a, RD19c): its type and name, and its dates; ▸ reads and shows what is right under it, in its place. Who
 * plans it drags its dates, and adds inside it.
 */
export function TimelineTask({ task, depth }: { task: Dated; depth: number }) {
  const how = useTimelineHow(), { view, today } = useTimeline()
  const [open, setOpen] = useState(false)
  const bar = barOf(task), dated = bar.start !== null || bar.due !== null || bar.beneath !== null
  const ours = task.project.id === how.only
  const startAt = ours ? how.startOf(task.id) : undefined, slices = ours ? how.workOf(task.id) : undefined
  const { button, box } = useAddHere({
    name: task.title, depth: depth + 1, quiet: true, onOpen: () => setOpen(true), onMade: how.onMade,
    to: task.mayPlan ? { kind: 'parent', task } : undefined,
  })
  const said = shortDates(bar, today)
  const { changeStart } = how, risk = task.atRisk && <RiskPill why={task.atRisk} />
  return (
    <>
      <TimelineRow
        depth={depth} testId="timeline-task" marked={how.fresh.includes(task.id)}
        name={(
          <>
            <TimelineOpener label={`Subtasks of ${task.title}`} open={task.progress || open ? open : null} onToggle={() => setOpen(!open)} />
            <TaskTypePill name={task.type.name} kind={task.type.kind} />
            <Link to={taskHref(task.key)} title={`${task.title} · ${task.key} · ${task.status}`} className={`min-w-0 rounded text-text-primary hover:underline ${view ? 'truncate leading-8' : 'line-clamp-2 py-1 break-words'} ${FOCUS_RING_INSET}`}>{task.title}</Link>
            {view && risk}
            {button}
          </>
        )}
        track={(
          <>
            {!dated && <NoDate />}
            {view && (dated || startAt || slices) && (
              <TaskBar
                task={bar} startAt={startAt} slices={slices} onOpen={() => how.open(task)}
                onChangePlan={task.mayPlan ? change => how.changePlan(task, change) : undefined} onChangeStart={ours && changeStart ? at => changeStart(task, at) : undefined}
              />
            )}
          </>
        )}
        // Without the chart, what is said of it stands under its dates, and the name has the room.
        end={<span className="flex flex-col items-end gap-0.5 py-1"><span className={TONE[said.tone]}>{said.words}</span>{risk}</span>}
      />
      {box}
      {open && <TimelineUnder asked={{ taskId: task.id }} what={`What is under ${task.title}`} depth={depth + 1} />}
    </>
  )
}

/** What stands under an opened row, so many at a time: each read by itself, so one that fails says so there. */
export function TimelineUnder({ asked, what, depth }: { asked: TimelineRowsArgs; what: string; depth: number }) {
  const [pages, setPages] = useState(1)
  return Array.from({ length: pages }, (_, n) => (
    <Page key={n} asked={asked} skip={n * PAGE} what={what} depth={depth} last={n === pages - 1} onMore={() => setPages(pages + 1)} />
  ))
}
/** As many as the server answers at a time. */
const PAGE = 200

function Page({ asked, skip, what, depth, last, onMore }: { asked: TimelineRowsArgs; skip: number; what: string; depth: number; last: boolean; onMore: () => void }) {
  const { live } = useTimelineHow()
  const query = useQuery(getTimelineRows, { ...asked, skip })
  const read = useBackgroundRead(query, { what })
  const data = query.data as TimelineRows | undefined
  useLivePlan([...live, ...(data?.rows ?? []).map(r => r.project.id)], () => { void query.refetch() })
  useCovered(useId(), data && spanOf(data.rows.map(daysOf)))
  if (read.failedWithoutData) return <TimelineBand depth={depth}><div className="py-1.5">{read.nudge}</div></TimelineBand>
  if (!data) return <TimelineBand depth={depth}><p className="text-small leading-8 text-text-muted">Loading…</p></TimelineBand>
  const { rows, left, unseen } = data
  return (
    <>
      {read.nudge && <TimelineBand depth={depth}><div className="py-1.5">{read.nudge}</div></TimelineBand>}
      {rows.map(r => <TimelineTask key={r.id} task={r} depth={depth} />)}
      {last && left > 0 && <TimelineBand depth={depth}><div className="py-1.5"><Button variant="secondary" size="sm" onClick={onMore}>Show {Math.min(left, PAGE)} more</Button></div></TimelineBand>}
      {last && unseen > 0 && <TimelineBand depth={depth}><p className="text-small leading-8 text-text-muted">{unseenTasksWords(unseen)}</p></TimelineBand>}
      {rows.length === 0 && skip === 0 && unseen === 0 && <TimelineBand depth={depth}><p className="text-small leading-8 text-text-muted">Nothing is under it.</p></TimelineBand>}
    </>
  )
}
