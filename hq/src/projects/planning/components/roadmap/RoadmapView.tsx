import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { getProjectSpaces, getRoadmap, useQuery } from 'wasp/client/operations'
import { Button, EmptyState, FOCUS_RING } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { taskRights } from '../../../../shared/hooks/useTaskRights'
import type { ProjectSpaceRow } from '../../../screen/projectGroups'
import { sameSide } from '../../../newTask/privateTasks'
import { isOwn, projectLabel, type ListedProject } from '../../roadmapProjects'
import type { MilestoneNamed, RoadmapGroup } from '../../roadmapTypes'
import { filtersOf, fromDayOf, groupByOf, roadmapModeOf, scaleOf, withDates, withFilters, withView } from '../../paths'
import { noMilestoneHref } from '../links'
import { OperationalPart } from './OperationalPart'
import { useLivePlan } from '../useLivePlan'
import { RoadmapTimeline } from '../timeline/RoadmapTimeline'
import { ZoomTools } from './FlowSections'
import { FirstMilestone, NewOnRoadmap } from './NewOnRoadmap'
import { ReleasedSections } from './ReleasedSections'
import { RoadmapGroups } from './RoadmapGroups'
import { MilestonePart, NoMilestonePart } from './RoadmapParts'
import type { AddsHere } from './RoadmapSections'
import { ShowAs } from './ShowAs'
import { useCardMoves } from './useCardMoves'
import { chosenFrom, type FromWorld } from './view/fromChoices'
import { useKeepPlace } from './view/useKeepPlace'
import { useViewPanel } from './view/useViewPanel'
import { ViewPanel } from './view/ViewPanel'
import { filterRows, filtersSaid } from './view/viewWords'

/** A change in a project the person sees is told as it happens (`useLivePlan`). What is out of their sight counts here too, and isn't told. */
const ROADMAP_REFRESH_MS = 30_000
/** The most ids hq keeps in sight for one read. */
const KEPT = 100
const NO_OPTIONS = { statuses: [], agents: [], from: null }

/**
 * The roadmap (roadmap.md, part 1), the same on the rail and in a project: its groups, then the released milestones, and
 * beside or over them the View panel, which says how it is looked at. The roadmap scrolls by itself, so the panel stays.
 * `only`: the one project it is of. `projects`: every project the person sees, in the rail's panel's order.
 */
export function RoadmapView({ only, projects, chooser }: {
  only?: string
  projects: readonly ListedProject[]
  /** Which project's, on a phone, where the panel isn't beside it. */
  chooser?: ReactNode
}) {
  const [params, setParams] = useSearchParams()
  const mode = roadmapModeOf(params), groupBy = groupByOf(params), filters = filtersOf(params)
  const flow = mode === 'flow', dates = mode === 'timeline'
  const [zoom, setZoom] = useState(1)
  const frame = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null)
  const beforeItMoves = useRef(() => {})
  const panel = useViewPanel(frame, () => beforeItMoves.current())
  beforeItMoves.current = useKeepPlace(scroller, panel.place)
  // Made here: in sight though the filters would hide it, until the page is left (RD7b).
  const [fresh, setFresh] = useState<readonly string[]>([])
  const onMade = useCallback((id: string) => setFresh(now => (now.includes(id) ? now : [...now, id].slice(-KEPT))), [])
  const query = useQuery(getRoadmap, { projectId: only, flow, groupBy, ...(dates ? { dates } : {}), ...filters, ...(fresh.length > 0 ? { keep: [...fresh] } : {}) }, { refetchInterval: ROADMAP_REFRESH_MS, keepPreviousData: true })
  const read = useBackgroundRead(query, { what: 'The roadmap', pollMs: ROADMAP_REFRESH_MS })
  const { data: spaces } = useQuery(getProjectSpaces)
  const { data } = query
  const groups = data?.groups ?? []
  const sections = groups.flatMap(g => g.sections), nones = groups.flatMap(g => (g.none ? [g.none] : []))
  const cards = [...sections, ...nones].flatMap(p => p.cards)
  const live = only ? [only, ...sections.map(s => s.milestone.project?.id), ...cards.map(c => c.project.id)] : projects.filter(p => !p.closedAt).map(p => p.id)
  useLivePlan(live, () => { void query.refetch() })
  const moves = useCardMoves(cards)
  const plansIn = projects.filter(p => !taskRights(p).whyNotPlan)
  const planned = only ? plansIn.filter(p => p.id === only) : plansIn
  const placeOf = (id?: string) => { const p = plansIn.find(x => x.id === id); return p && { id: p.id, key: p.key, name: projectLabel(p), own: isOwn(p) } }
  /**
   * On another project's milestone, this project's roadmap shows its own tasks alone, so what is made there starts as its own.
   * Their own private tasks and what others read aren't offered for each other's milestones (RD7a).
   */
  const addsTo = ({ id, name, project, released }: MilestoneNamed): AddsHere | undefined => {
    if (!id || !project || released || projects.find(p => p.id === project.id)?.closedAt) return undefined
    const own = projects.some(p => p.id === project.id && isOwn(p)), offered = (p: ListedProject) => sameSide({ own: isOwn(p) }, { own }), here = plansIn.find(p => p.id === only)
    const takes = here ? offered(here) : plansIn.some(offered)
    return takes ? { to: { kind: 'milestone', milestone: { id, name, project }, start: placeOf(only) }, onMade } : undefined
  }
  const addsToNone = (project: RoadmapGroup['project']): AddsHere | undefined => {
    const whose = only ?? project?.id, start = placeOf(whose)
    return start || (whose === undefined && plansIn.length > 0) ? { to: { kind: 'none', start }, onMade } : undefined
  }
  const addsOperational = (project: RoadmapGroup['project']): AddsHere | undefined => {
    const whose = only ?? project?.id, start = placeOf(whose)
    return start || (whose === undefined && plansIn.length > 0) ? { to: { kind: 'operational', start }, onMade } : undefined
  }
  const { from, noMilestone: _, operational: __, ...cardFilters } = filters
  const onlyKey = projects.find(p => p.id === only)?.key
  const listOfNone = (project: RoadmapGroup['project']) => noMilestoneHref({ projectKey: onlyKey ?? project?.key, from })
  const laneAt = (project: RoadmapGroup['project']) => ({ projectKey: onlyKey ?? project?.key, from })
  const add = planned.length > 0 && <NewOnRoadmap projects={planned} asksProject={!only} onMade={onMade} />
  const narrowsCards = Object.keys(cardFilters).length > 0, narrowed = Object.keys(filters).length > 0
  const nothing = !!data && groups.length === 0
  const empty = nothing && data.released === 0 && !narrowed
  // Milestones with every card of them filtered out say nothing anyone asked for.
  const noMatch = !!data && narrowed && (nothing ? data.released === 0 || narrowsCards : narrowsCards && cards.length === 0)
  const how = { mode, zoom, moves, fresh }
  // The address as it is about to be: it changes once the roadmap is drawn again, and another choice may come before that.
  const address = useRef(params)
  useLayoutEffect(() => { address.current = params }, [params])
  const change = (next: (now: URLSearchParams) => URLSearchParams) => {
    address.current = next(address.current)
    setParams(address.current, { replace: true })
  }
  const clear = () => change(now => withFilters(now, {}))
  const world: FromWorld = { projects, spaces: (spaces ?? []) as ProjectSpaceRow[], only: only === undefined ? null : { id: only, listed: data?.options.from ?? [] } }
  const rows = filterRows(data?.options ?? NO_OPTIONS, filters), said = filtersSaid(filters, rows, chosenFrom(world, from ?? []).map(c => c.name))
  return (
    <div ref={frame} className="relative flex min-h-0 min-w-0 flex-1 bg-surface-1">
      <div ref={scroller} data-testid="roadmap-scroller" inert={panel.place === 'sheet'} className="min-w-0 flex-1 scroll-pt-14 overflow-y-auto">
        <div className="space-y-4 px-6 pb-10 pt-6 max-lg:px-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="mr-auto text-h2 font-medium text-text-primary">Roadmap</h1>
            {chooser}
            <ShowAs mode={mode} onChange={next => change(now => withView(now, { mode: next }))} />
            {panel.place !== 'docked' && (
              <Button ref={opener} variant="secondary" aria-expanded={panel.place !== null} onClick={panel.place ? panel.close : panel.open}>View{said.length > 0 && ` · ${said.length}`}</Button>
            )}
            {add}
          </div>
          {panel.place !== 'docked' && said.length > 0 && (
            <p className="-mt-2 flex flex-wrap items-center gap-x-2 text-small text-text-secondary">
              <span className="min-w-0 break-words">{said.join(' · ')}</span>
              <button type="button" onClick={clear} className={`rounded text-link hover:underline max-sm:min-h-11 ${FOCUS_RING}`}>Clear</button>
            </p>
          )}
          {!read.failedWithoutData && read.nudge}
          {read.failedWithoutData ? read.nudge
            : !data ? <p className="text-small text-text-muted">Loading…</p>
              : empty ? <EmptyState variant="inline" title="Nothing has a milestone yet" action={planned.length > 0 && <FirstMilestone projects={planned} asksProject={!only} onMade={onMade} />} />
                : dates && !noMatch ? (
                  <RoadmapTimeline
                    key={groupBy} groups={groups} projects={projects} only={only} released={data.released} asked={{ projectId: only, ...filters }} covers={data.covers ?? null} live={live} fresh={fresh} onMade={onMade}
                    addsTo={addsTo} addsOperational={addsOperational} laneAt={laneAt} addsToNone={addsToNone} listOfNone={listOfNone} scale={scaleOf(params)} onScale={scale => change(now => withDates(now, { scale }))} from={fromDayOf(params)} onFrom={day => change(now => withDates(now, { day }))}
                  />
                ) : (
                  <>
                    {noMatch
                      ? <EmptyState variant="inline" title="Nothing matches the filters" action={<Button variant="secondary" onClick={clear}>Clear filters</Button>} />
                      : (
                        <RoadmapGroups
                          groups={groups} projects={projects}
                          drawSection={(s, key, saysProject) => <MilestonePart key={key} section={s} saysProject={saysProject} adds={addsTo(s.milestone)} how={how} />}
                          drawOperational={(lane, titled, project) => <OperationalPart key="operational" lane={lane} at={laneAt(project)} titled={titled} adds={addsOperational(project)} moves={mode === 'cards' ? moves : undefined} />}
                          drawNone={(none, titled, project) => <NoMilestonePart key="none" none={none} href={listOfNone(project)} titled={titled} adds={addsToNone(project)} how={how} />}
                        />
                      )}
                    <ReleasedSections
                      key={JSON.stringify([mode, filters])} asked={{ projectId: only, flow, ...filters }} total={data.released} live={live}
                      draw={(s, key) => <MilestonePart key={key} section={s} saysProject={s.milestone.project?.id !== only} how={how} />}
                    />
                    {flow && !noMatch && <ZoomTools zoom={zoom} flows={[...sections.map(s => ({ cards: s.cards, ends: true, ungrouped: s.ungrouped.total > 0 })), ...nones.map(n => ({ cards: n.cards, ends: false, ungrouped: n.ungrouped.total > 0 }))]} onZoom={setZoom} />}
                  </>
                )}
          {moves.dialog}
        </div>
      </div>
      <ViewPanel
        panel={panel} opener={opener} groupBy={only ? undefined : groupBy} onGroupBy={next => change(now => withView(now, { groupBy: next }))}
        filters={filters} onFilters={next => change(now => withFilters(now, next))} rows={rows} world={world} flow={flow}
      />
    </div>
  )
}
