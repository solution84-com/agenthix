import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { nextGroupOf, type NextGroup } from '../workOrder'
import type { WorkList, WorkRow } from '../workTypes'
import { GroupLine, Section, ShowMore } from './Section'
import { WorkRowItem, type OpensAt } from './WorkRowItem'
import { NEXT_LABELS } from './workWords'

export const NOW_ID = 'work-now'
export const NEXT_ID = 'work-next'
/** How many each shows at first (H7, H12): of a project on Home, and in all on an Overview. */
const OF_EACH = 3, NOW_FIRST = 8, DATED_FIRST = 8, UNDATED_FIRST = 5

const LINK = `rounded text-link hover:underline ${FOCUS_RING}`

type Shared = {
  now: Date
  today: string
  opensAt: OpensAt
  /** What the page has shown in full since Late was pressed. */
  all: boolean
  /** Where those that aren't sent are. */
  rest: string
}

/** What isn't sent, which is on Tasks. */
const Rest = ({ more, to }: { more: number; to: string }) =>
  more > 0 ? <p className="border-t border-border-subtle px-4 py-2.5 text-small"><Link to={to} className={LINK}>{more} more in Tasks</Link></p> : null

/** Some rows, then Show more, which leaves the focus on the first it uncovered. */
function Rows({ rows, first, all, what, row }: { rows: readonly WorkRow[]; first: number; all: boolean; what?: string; row: (r: WorkRow) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => { if (open) list.current?.querySelectorAll<HTMLElement>(':scope > li')[first]?.querySelector('a')?.focus() }, [open, first])
  // One more than fits is shown rather than counted.
  const shown = open || all || rows.length <= first + 1 ? rows : rows.slice(0, first)
  return (
    <>
      <ul ref={list}>{shown.map(row)}</ul>
      {rows.length > shown.length && <ShowMore count={rows.length - shown.length} what={what} onClick={() => setOpen(true)} />}
    </>
  )
}

/** Now (H7 to H10): what is In progress, and what was done today. `byProject`: Home, where each project is a group. */
export function NowSection({ list, byProject = false, now, today, opensAt, all, rest }: Shared & { list: WorkList; byProject?: boolean }) {
  if (list.rows.length === 0) return null
  const row = (r: WorkRow) => <WorkRowItem key={r.id} r={r} now={now} today={today} opensAt={opensAt} dated />
  const groups = new Map<string, WorkRow[]>()
  for (const r of list.rows) groups.set(r.project.id, [...(groups.get(r.project.id) ?? []), r])
  return (
    <Section id={NOW_ID} title="Now">
      {byProject ? [...groups.values()].map(rows => (
        <div key={rows[0]!.project.id}>
          <GroupLine>{rows[0]!.project.name}</GroupLine>
          <Rows rows={rows} first={OF_EACH} all={all} what={`in ${rows[0]!.project.name}`} row={row} />
        </div>
      )) : <Rows rows={list.rows} first={NOW_FIRST} all={all} what="in Now" row={row} />}
      <Rest more={list.more} to={rest} />
    </Section>
  )
}

/** Next (H12 to H15): what isn't started, by when it is due; on an Overview then those with no date. */
export function NextSection({ list, project = false, sprint, now, today, opensAt, all, rest }: Shared & { list: WorkList; /** Each says its project: Home. */ project?: boolean; /** The sprint running, whose tasks with no date follow. */ sprint?: string }) {
  if (list.rows.length === 0) return null
  const dated = list.rows.filter(r => r.due !== null), undated = list.rows.filter(r => r.due === null)
  // `later` says its dates: the other groups are the date.
  const row = (group: NextGroup) => (r: WorkRow) => <WorkRowItem key={r.id} r={r} now={now} today={today} opensAt={opensAt} project={project} dated={group === 'week' || group === 'later'} />
  return (
    <Section id={NEXT_ID} title="Next">
      <Dated rows={dated} today={today} all={all} row={row} />
      {undated.length > 0 && (
        <>
          <GroupLine>{sprint ? `${sprint}, no date` : NEXT_LABELS.none}</GroupLine>
          <Rows rows={undated} first={UNDATED_FIRST} all={all} what="with no date" row={row('none')} />
        </>
      )}
      <Rest more={list.more} to={rest} />
    </Section>
  )
}

const GROUPS: readonly NextGroup[] = ['today', 'tomorrow', 'week', 'later']

function Dated({ rows, today, all, row }: { rows: readonly WorkRow[]; today: string; all: boolean; row: (group: NextGroup) => (r: WorkRow) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const lists = useRef<HTMLDivElement>(null)
  useEffect(() => { if (open) lists.current?.querySelectorAll<HTMLElement>('ul > li')[DATED_FIRST]?.querySelector('a')?.focus() }, [open])
  const shown = open || all || rows.length <= DATED_FIRST + 1 ? rows : rows.slice(0, DATED_FIRST)
  return (
    <div ref={lists}>
      {GROUPS.map(group => {
        const here = shown.filter(r => nextGroupOf(r.due, today) === group)
        return here.length > 0 && <div key={group}><GroupLine>{NEXT_LABELS[group]}</GroupLine><ul>{here.map(row(group))}</ul></div>
      })}
      {rows.length > shown.length && <ShowMore count={rows.length - shown.length} what="with a date" onClick={() => setOpen(true)} />}
    </div>
  )
}
