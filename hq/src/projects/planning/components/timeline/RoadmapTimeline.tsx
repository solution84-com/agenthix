import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { getReleasedMilestones, getRoadmapWork, useQuery } from 'wasp/client/operations'
import { Button, FOCUS_RING, PlaceAvatar } from '@agenthix/ui/primitives'
import { Nudge, useBackgroundRead } from '@agenthix/ui/attention'
import { SprintBars, TimelineBand, TimelineChart, TimelineRow, useCovered, type TimelineScale, type TimelineSlice } from '@agenthix/ui/timeline'
import { useTaskRights } from '../../../../shared/hooks/useTaskRights'
import { useNow } from '../../../pages/useNow'
import { projectLabel, type ListedProject } from '../../roadmapProjects'
import { spanOf, type Days } from '../../rowDates'
import type { ChosenFilters } from '../../paths'
import type { MilestoneNamed, RoadmapGroup, RoadmapSection } from '../../roadmapTypes'
import type { RoadmapWork } from '../../roadmapWork'
import { groupSaysProject, groupTitle, sectionKey } from '../../roadmapWords'
import { useLivePlan } from '../useLivePlan'
import { inPanelOrder } from '../roadmap/RoadmapGroups'
import type { AddsHere } from '../roadmap/RoadmapSections'
import { taskHref } from '../links'
import type { LaneAt } from '../roadmap/OperationalPart'
import { TimelineMilestone, TimelineNoMilestone, TimelineOperational } from './TimelineMilestone'
import { TimelineHowContext, type TimelineHow } from './timelineHow'
import { useDateChanges } from './useDateChanges'
import { useNameWidth } from './useNameWidth'

/** The site is asked again this often, so a run's slice grows while the person watches. */
const WORK_REFRESH_MS = 30_000

/**
 * The roadmap over dates, its third view (roadmap.md RD19): the same groups, milestones, filters and totals as Cards and
 * Flow, as rows that open in place beside a chart. What is under a row is read when it is opened.
 */
export function RoadmapTimeline({ groups, projects, only, released, asked, covers, live, fresh, onMade, addsTo, addsOperational, laneAt, addsToNone, listOfNone, scale, onScale, from, onFrom }: {
  groups: readonly RoadmapGroup[]
  projects: readonly ListedProject[]
  only?: string
  /** How many milestones have been released. */
  released: number
  /** The roadmap's own project and filters. */
  asked: ChosenFilters & { projectId?: string }
  /** The days of everything on it. */
  covers: Days | null
  live: readonly (string | undefined)[]
  fresh: readonly string[]
  onMade: (id: string) => void
  addsTo: (m: MilestoneNamed) => AddsHere | undefined
  addsOperational: (project: RoadmapGroup['project']) => AddsHere | undefined
  /** Where everything operational is listed. */
  laneAt: (project: RoadmapGroup['project']) => LaneAt
  addsToNone: (project: RoadmapGroup['project']) => AddsHere | undefined
  /** Where the ungrouped tasks with no milestone are listed. */
  listOfNone: (project: RoadmapGroup['project']) => string
  scale: TimelineScale
  onScale: (scale: TimelineScale) => void
  from?: string
  onFrom: (day: string | undefined) => void
}) {
  const navigate = useNavigate()
  const now = useNow()
  const [namePx, setNamePx] = useNameWidth()
  const { changePlan, changeStart, dialog } = useDateChanges()
  const work = useQuery(getRoadmapWork, { projectId: only ?? '' }, { enabled: only !== undefined, refetchInterval: WORK_REFRESH_MS })
  const beside = useBackgroundRead(work, { what: 'Its sprints and work', pollMs: WORK_REFRESH_MS })
  const held = only === undefined ? undefined : work.data as RoadmapWork | undefined
  const { whyNotWork } = useTaskRights(only)
  const { starts, slices } = useMemo(() => {
    const slices = new Map<string, TimelineSlice[]>()
    for (const s of held?.runs.slices ?? []) slices.set(s.taskId, [...(slices.get(s.taskId) ?? []), s])
    return { starts: new Map((held?.starts ?? []).map(s => [s.taskId, new Date(s.startAt)])), slices }
  }, [held])
  const how: TimelineHow = {
    only, from: asked.from, live, fresh, onMade, open: t => navigate(taskHref(t.key)), changePlan,
    startOf: id => starts.get(id), workOf: id => slices.get(id), changeStart: only !== undefined && !whyNotWork ? changeStart : undefined,
  }
  const draw = (s: RoadmapSection, key: string, saysProject: boolean, depth: number, adds?: AddsHere) => <TimelineMilestone key={key} section={s} saysProject={saysProject} adds={adds} depth={depth} />
  return (
    <TimelineHowContext value={how}>
      {only !== undefined && <Nudge place="meta" reserve>{held?.runs.unavailable && 'Runs could not be read from the site, so the work done is not shown.'}</Nudge>}
      {only !== undefined && beside.nudge}
      <TimelineChart label="Roadmap over dates" scale={scale} onScale={onScale} now={now} covers={covers} from={from} onFrom={onFrom} namePx={namePx} onNamePx={setNamePx}>
        {held && <Work work={held} />}
        {inPanelOrder(groups, projects).map((g) => {
          const titled = g.kind !== 'all' && g.kind !== 'operational' && g.kind !== 'none', depth = titled ? 1 : 0
          const inside = (
            <>
              {g.sections.map((s, n) => draw(s, sectionKey(s, n), groupSaysProject(g), depth, addsTo(s.milestone)))}
              {g.operational && <TimelineOperational lane={g.operational} at={laneAt(g.project)} adds={addsOperational(g.project)} depth={depth} />}
              {g.none && <TimelineNoMilestone none={g.none} href={listOfNone(g.project)} projectId={only ?? g.project?.id} adds={addsToNone(g.project)} depth={depth} />}
            </>
          )
          if (!titled) return <div key={g.kind}>{inside}</div>
          const listed = projects.find(p => p.id === g.project?.id)
          return (
            <Group
              key={g.project?.id ?? g.product?.id ?? g.kind} title={g.project ? projectLabel(listed ?? g.project) : groupTitle(g)!} folds={g.kind !== 'own' && g.kind !== 'others'}
              tile={g.project && <PlaceAvatar kind="project" id={g.project.id} name={g.project.name} size="xs" />}
            >
              {inside}
            </Group>
          )
        })}
        <Released key={JSON.stringify(asked)} asked={asked} total={released} live={live} draw={(s, key) => draw(s, key, s.milestone.project?.id !== only, 0)} />
      </TimelineChart>
      {dialog}
    </TimelineHowContext>
  )
}

/** A project's sprints, as a row on top, and the days the chart reaches for them and for its work. */
function Work({ work: { sprints, starts, runs } }: { work: RoadmapWork }) {
  const day = (at: Date | string) => new Date(at).toISOString().slice(0, 10)
  useCovered('work', spanOf([
    ...sprints.map(s => ({ from: day(s.startDate), to: day(s.finishDate) })), ...starts.map(s => ({ from: day(s.startAt), to: day(s.startAt) })), ...runs.slices.map(s => ({ from: day(s.start), to: day(s.end ?? s.start) })),
  ]))
  const said = (s: RoadmapWork['sprints'][number]) => `${s.label}, ${s.startDate} to ${s.finishDate}`
  return sprints.length > 0 && (
    <TimelineRow
      name={<span className="pl-5 leading-8 text-text-muted">Sprints<span className="sr-only">: {sprints.map(said).join('; ')}</span></span>}
      track={<SprintBars sprints={sprints} />}
    />
  )
}

function Group({ title, tile, folds, children }: { title: string; tile?: ReactNode; folds: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(true)
  const name = <>{tile}<span className="min-w-0 truncate text-body font-medium text-text-primary">{title}</span></>
  return (
    <section aria-label={title} data-testid="roadmap-group">
      <TimelineBand strong>
        <h2 className="flex min-h-9 items-center">
          {folds ? (
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`flex min-w-0 items-center gap-2 rounded py-1 pr-2 text-left max-sm:min-h-11 ${FOCUS_RING}`}>
              <span className="text-text-muted">{open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}</span>{name}
            </button>
          ) : name}
        </h2>
      </TimelineBand>
      {open && children}
    </section>
  )
}

/** As many as the server answers at a time. */
const PAGE = 10
type Draw = (section: RoadmapSection, key: string) => ReactNode

/** The released ones (RD2), closed, under the rest, ten at a time, each ten a read of its own. */
function Released({ asked, total, live, draw }: { asked: ChosenFilters & { projectId?: string }; total: number; live: readonly (string | undefined)[]; draw: Draw }) {
  const [pages, setPages] = useState(1)
  if (total === 0) return null
  const left = total - pages * PAGE
  return (
    <>
      {Array.from({ length: pages }, (_, n) => <ReleasedPage key={n} asked={asked} skip={n * PAGE} live={live} draw={draw} />)}
      {left > 0 && <TimelineBand><div className="py-1.5"><Button variant="secondary" size="sm" onClick={() => setPages(pages + 1)}>Show {Math.min(left, PAGE)} more released</Button></div></TimelineBand>}
    </>
  )
}

function ReleasedPage({ asked, skip, live, draw }: { asked: ChosenFilters & { projectId?: string }; skip: number; live: readonly (string | undefined)[]; draw: Draw }) {
  const query = useQuery(getReleasedMilestones, { ...asked, dates: true, skip })
  useLivePlan(live, () => { void query.refetch() })
  const read = useBackgroundRead(query, { what: 'The released milestones' })
  useCovered(`released-${skip}`, query.data?.covers)
  const { data } = query
  return (
    <>
      {(read.nudge || !data) && <TimelineBand><div className="py-1.5 text-small text-text-muted">{read.nudge ?? 'Loading…'}</div></TimelineBand>}
      {data?.sections.map((s, n) => draw(s, sectionKey(s, n)))}
    </>
  )
}
