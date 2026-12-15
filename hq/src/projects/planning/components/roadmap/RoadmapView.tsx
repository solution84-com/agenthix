import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Plus } from 'lucide-react'
import { getRoadmap, useQuery } from 'wasp/client/operations'
import { Button, EmptyState } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { usePhoneActions } from '../../../../shared/layouts/phoneActions'
import { taskRights } from '../../../../shared/hooks/useTaskRights'
import type { ListedProject } from '../../roadmapProjects'
import { sectionKey } from '../../roadmapWords'
import type { RoadmapSection } from '../../roadmapRead'
import { roadmapModeOf, VIEW_PARAM, type RoadmapMode } from '../../paths'
import { useLivePlan } from '../useLivePlan'
import { AddMilestoneDialog } from './AddMilestoneDialog'
import { FlowSection, ZoomTools } from './FlowSections'
import { ReleasedSections } from './ReleasedSections'
import { CardSection } from './RoadmapSections'
import { ShowAs } from './ShowAs'
import { useCardMoves } from './useCardMoves'

/** A change in a project the person sees is told as it happens (`useLivePlan`). What is out of their sight counts here too, and isn't told. */
const ROADMAP_REFRESH_MS = 30_000

/**
 * The roadmap (roadmap.md, part 1), the same on the rail and in a project: a section for each milestone, next first,
 * then those with no date, then the released ones. `only`: the one project it is of. `projects`: every project the
 * person sees, for whether and where they may add one.
 */
export function RoadmapView({ only, projects, chooser }: {
  only?: string
  projects: readonly ListedProject[]
  /** Which project's, on a phone, where the panel isn't beside it. */
  chooser?: ReactNode
}) {
  const [params, setParams] = useSearchParams()
  const mode = roadmapModeOf(params)
  const flow = mode === 'flow'
  const [zoom, setZoom] = useState(1)
  const query = useQuery(getRoadmap, { projectId: only, flow }, { refetchInterval: ROADMAP_REFRESH_MS })
  const read = useBackgroundRead(query, { what: 'The roadmap', pollMs: ROADMAP_REFRESH_MS })
  const shown = (query.data?.sections ?? []).flatMap(s => [s.milestone.project?.id, ...s.cards.map(c => c.project.id)])
  const live = only ? [only, ...shown] : projects.filter(p => !p.closedAt).map(p => p.id)
  useLivePlan(live, () => { void query.refetch() })
  const moves = useCardMoves()
  const [adding, setAdding] = useState(false)
  const planned = projects.filter(p => !taskRights(p).whyNotPlan && (!only || p.id === only))
  const open = () => setAdding(true)
  // On a phone it is in the top bar's ⋯, as every screen's actions are.
  const inTopBar = usePhoneActions(planned.length > 0 ? [{ label: 'Add milestone', onSelect: open }] : null)
  const add = planned.length > 0 && <Button variant="secondary" leadingIcon={<Plus size={14} aria-hidden />} onClick={open}>Add milestone</Button>
  const { data } = query
  const empty = !!data && data.sections.length === 0 && data.released === 0
  const draw = (s: RoadmapSection) => (flow
    ? <FlowSection key={sectionKey(s)} section={s} only={only} zoom={zoom} />
    : <CardSection key={sectionKey(s)} section={s} only={only} moves={moves} />)
  const showAs = (next: RoadmapMode) => setParams((now) => {
    const p = new URLSearchParams(now)
    if (next === 'flow') p.set(VIEW_PARAM, next)
    else p.delete(VIEW_PARAM)
    return p
  }, { replace: true })
  return (
    <div className="space-y-4 px-6 py-6 max-lg:px-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-h2 font-medium text-text-primary">Roadmap</h1>
        {chooser}
        <ShowAs mode={mode} onChange={showAs} />
        {add && !empty && <span className={inTopBar ? 'max-lg:hidden' : ''}>{add}</span>}
      </div>
      {!read.failedWithoutData && read.nudge}
      {read.failedWithoutData ? read.nudge
        : !data ? <p className="text-small text-text-muted">Loading…</p>
          : empty ? <EmptyState variant="inline" title="Nothing has a milestone yet" action={add} />
            : <>{data.sections.map(draw)}<ReleasedSections key={mode} projectId={only} flow={flow} total={data.released} live={live} draw={draw} />{flow && <ZoomTools zoom={zoom} sections={data.sections} onZoom={setZoom} />}</>}
      {adding && <AddMilestoneDialog projects={planned} asksProject={!only} onClose={() => setAdding(false)} />}
      {moves.dialog}
    </div>
  )
}
