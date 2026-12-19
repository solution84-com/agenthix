import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { FOCUS_RING, StatePill } from '@agenthix/ui/primitives'
import { MilestoneBlock, MilestoneFlag, NoDate, TimelineBand, TimelineOpener, TimelineRow } from '@agenthix/ui/timeline'
import { milestonePageHref, ungroupedHref } from '../links'
import type { MilestoneTotal } from '../../progress'
import type { NoneShown, RoadmapSection, ShownCards } from '../../roadmapTypes'
import type { OperationalLane } from '../../operationalLane'
import { hiddenWords, laneWords, nothingWords, OPERATIONAL_WORK, sectionMeta, showAllWords, splitWords, tasksWords, UNGROUPED, unseenTasksWords } from '../../roadmapWords'
import type { TimelineRowsArgs } from '../../timelineRows'
import { MilestoneOutOfSight } from '../task/OutOfSight'
import { laneHref, type LaneAt } from '../roadmap/OperationalPart'
import { NO_MILESTONE, type AddsHere } from '../roadmap/RoadmapSections'
import { useAddHere } from './AddHere'
import { TimelineTask, TimelineUnder } from './TimelineTask'
import { useTimelineHow } from './timelineHow'

const Line = ({ depth, children }: { depth: number; children: ReactNode }) => <TimelineBand depth={depth}><p className="text-small leading-8 text-text-muted">{children}</p></TimelineBand>

/** The tasks in no card, as one row that opens in its place (RD19b). It is no task: it has no type and no dates, and nothing is added in it. */
function Ungrouped({ count, href, asked, depth, startsOpen }: { count: MilestoneTotal; /** Where they are listed. */ href: string; asked: TimelineRowsArgs; depth: number; startsOpen: boolean }) {
  const [chosen, setOpen] = useState<boolean | null>(null)
  const open = chosen ?? startsOpen
  return (
    <>
      <TimelineRow
        depth={depth} testId="timeline-ungrouped"
        name={(
          <>
            <TimelineOpener label={UNGROUPED} open={open} onToggle={() => setOpen(!open)} />
            <Link to={href} className={`truncate rounded leading-8 text-text-secondary hover:underline ${FOCUS_RING}`}>{UNGROUPED}</Link>
            <span className="shrink-0 text-micro tabular-nums text-text-muted">{tasksWords(count.total)}{count.done > 0 && `, ${count.done} done`}</span>
            {count.atRisk > 0 && <StatePill tone="warning">{count.atRisk} at risk</StatePill>}
          </>
        )}
      />
      {open && <TimelineUnder asked={asked} what={UNGROUPED} depth={depth + 1} />}
    </>
  )
}

/** The cards of a part, then what is in none of them, then what the filters hide. `made`: what was just added to this part. */
function Inside({ part, ungrouped, href, asked, depth, made }: { part: ShownCards; ungrouped: MilestoneTotal; href: string; asked: TimelineRowsArgs; depth: number; made: readonly string[] }) {
  return (
    <>
      {part.cards.map(c => <TimelineTask key={c.id} task={c} depth={depth} />)}
      {ungrouped.total > 0 && <Ungrouped count={ungrouped} href={href} asked={asked} depth={depth} startsOpen={made.some(id => !part.cards.some(c => c.id === id))} />}
      {part.hidden > 0 && <Line depth={depth}>{hiddenWords(part.hidden)}</Line>}
    </>
  )
}

/** Adding to a part, and what was added to it here. */
function usePart(name: string, depth: number, adds: AddsHere | undefined, startsOpen: boolean) {
  const { onMade } = useTimelineHow()
  const [open, setOpen] = useState(startsOpen)
  const [made, setMade] = useState<readonly string[]>([])
  const add = useAddHere({ name, depth: depth + 1, to: adds?.to, onOpen: () => setOpen(true), onMade: (id) => { setMade([...made, id]); onMade(id) } })
  return { open, toggle: () => setOpen(!open), made, ...add }
}

/** A milestone's row: ⚑ on its date, its line down through what is under it, and under its name what its head says elsewhere (RD3). */
export function TimelineMilestone({ section: s, saysProject, adds, depth }: { section: RoadmapSection; saysProject: boolean; adds?: AddsHere; depth: number }) {
  const { only } = useTimelineHow()
  const m = s.milestone, href = milestonePageHref(m)
  const { open, toggle, made, button, box } = usePart(m.name, depth, adds, !m.released)
  const nothing = nothingWords(s)
  return (
    <MilestoneBlock date={m.date}>
      <section aria-label={m.name}>
        <TimelineRow
          depth={depth} testId="timeline-milestone"
          name={(
            <>
              <span className="flex self-start pt-1.5"><TimelineOpener label={`What is in ${m.name}`} open={open} onToggle={toggle} /></span>
              <div className="min-w-0 flex-1 py-1.5">
                <h3 title={m.name} className={`flex min-w-0 gap-1 font-medium ${m.released ? 'text-text-secondary' : 'text-text-primary'}`}>
                  <span aria-hidden className="text-text-secondary">⚑</span>
                  {href ? <Link to={href} className={`min-w-0 truncate rounded hover:underline ${FOCUS_RING}`}>{m.name}</Link> : <span className="truncate">{m.name}</span>}
                </h3>
                <p className="text-micro text-text-secondary">
                  {[sectionMeta(m, saysProject), ...(s.total.total > 0 ? [`${s.total.done} of ${s.total.total} done`] : []), ...(s.split ? [splitWords(s)] : [])].join(' · ')}
                  {s.unseen > 0 && <>{' · '}{m.id ? <MilestoneOutOfSight milestone={{ id: m.id, name: m.name }} count={s.unseen} released={m.released} /> : unseenTasksWords(s.unseen)}</>}
                </p>
              </div>
              {button}
            </>
          )}
          track={m.date ? <MilestoneFlag name={m.name} date={m.date} /> : <NoDate />}
        />
        {open && (
          <>
            {box}
            <Inside part={s} ungrouped={s.ungrouped} href={ungroupedHref(m)} asked={{ milestone: m.id ?? m.address, projectId: only }} depth={depth + 1} made={made} />
            {nothing && <Line depth={depth + 1}>{nothing}</Line>}
          </>
        )}
      </section>
    </MilestoneBlock>
  )
}

/** Operational work: the roadmap's few rows of it over dates, and the way to the rest. */
export function TimelineOperational({ lane, at, adds, depth }: { lane: OperationalLane; at: LaneAt; adds?: AddsHere; depth: number }) {
  const { open, toggle, button, box } = usePart(OPERATIONAL_WORK, depth, adds, true)
  const more = showAllWords(lane)
  return (
    <section aria-label={OPERATIONAL_WORK}>
      <TimelineRow
        depth={depth} testId="timeline-milestone"
        name={(
          <>
            <TimelineOpener label="What is operational" open={open} onToggle={toggle} />
            <div className="flex min-w-0 flex-1 items-baseline gap-2">
              <h3 className="min-w-0 truncate font-medium leading-8 text-text-primary">{OPERATIONAL_WORK}</h3>
              <span className="shrink-0 text-micro text-text-secondary">{laneWords(lane, new Date())}</span>
            </div>
            {button}
          </>
        )}
      />
      {open && (
        <>
          {box}
          {lane.rows.map(t => <TimelineTask key={t.id} task={t} depth={depth + 1} />)}
          {more && <TimelineBand depth={depth + 1}><p className="text-small leading-8"><Link to={laneHref(lane, at)} className={`rounded text-link hover:underline ${FOCUS_RING}`}>{more}</Link></p></TimelineBand>}
        </>
      )}
    </section>
  )
}

/** What has no milestone: no date and no line. `projectId`: whose, where it is one project's. `href`: where its ungrouped tasks are listed. */
export function TimelineNoMilestone({ none, href, projectId, adds, depth }: { none: NoneShown; href: string; projectId?: string; adds?: AddsHere; depth: number }) {
  const { from } = useTimelineHow()
  const { open, toggle, made, button, box } = usePart(NO_MILESTONE, depth, adds, true)
  return (
    <section aria-label={NO_MILESTONE}>
      <TimelineRow
        depth={depth} testId="timeline-milestone"
        name={(
          <>
            <TimelineOpener label="What has no milestone" open={open} onToggle={toggle} />
            <div className="flex min-w-0 flex-1 items-baseline gap-2">
              <h3 className="min-w-0 truncate font-medium leading-8 text-text-primary">{NO_MILESTONE}</h3>
              {none.total.total > 0 && <span className="shrink-0 text-micro text-text-secondary">{none.total.done} of {none.total.total} done</span>}
            </div>
            {button}
          </>
        )}
      />
      {open && <>{box}<Inside part={none} ungrouped={none.ungrouped} href={href} asked={{ none: true, projectId, from }} depth={depth + 1} made={made} /></>}
    </section>
  )
}
