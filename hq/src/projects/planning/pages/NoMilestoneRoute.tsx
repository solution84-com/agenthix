import { useState } from 'react'
import { getNoMilestoneTasks, useQuery } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { NoMilestoneList } from '../components/item/NoMilestoneList'
import { NO_MILESTONE } from '../components/roadmap/RoadmapSections'
import { useLivePlan } from '../components/useLivePlan'
import { useRoadmapProjects } from '../useRoadmapProjects'
import { ListLoading, PlanListRoute, type ListOf } from './PlanListRoute'

const REFRESH_MS = 30_000
/** How many more are listed at a time. */
const MORE = 100

/** At `/milestones/none`: the ungrouped tasks with no milestone. */
export const NoMilestoneRoute = () => <PlanListRoute title={NO_MILESTONE} list={of => <Listed {...of} />} />

function Listed({ projectId, from }: ListOf) {
  const [limit, setLimit] = useState(MORE)
  const { projects } = useRoadmapProjects()
  const query = useQuery(getNoMilestoneTasks, { projectId, from, limit }, { refetchInterval: REFRESH_MS, keepPreviousData: true })
  const read = useBackgroundRead(query, { what: 'The tasks', pollMs: REFRESH_MS })
  useLivePlan(projectId ? [projectId] : (projects ?? []).filter(p => !p.closedAt).map(p => p.id), () => { void query.refetch() })
  if (read.failedWithoutData) return <div className="px-6 py-6 max-lg:px-3">{read.nudge}</div>
  if (!query.data) return <ListLoading />
  return (
    <>
      {read.nudge && <div className="px-6 pt-2 max-lg:px-3">{read.nudge}</div>}
      <NoMilestoneList tasks={query.data} onMore={() => setLimit(limit + MORE)} />
    </>
  )
}
