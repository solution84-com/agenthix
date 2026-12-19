import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { getNoMilestoneTasks, useQuery } from 'wasp/client/operations'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { PlaceDrillMobileHeader } from '../../../places/components/PlaceDrillMobileHeader'
import { placeNavOf } from '../../../places/placeNav'
import { sectionHref } from '../../../places/placeSections'
import { AppShell } from '../../../shared/layouts/AppShell'
import { placeHeadCrumbs } from '../../place/placeHeadCrumbs'
import { useProjectPlace } from '../../place/useProjectPlace'
import { NoMilestoneList } from '../components/item/NoMilestoneList'
import { NO_MILESTONE } from '../components/roadmap/RoadmapSections'
import { useLivePlan } from '../components/useLivePlan'
import { filtersOf, PROJECT_PARAM, ROADMAP_HREF, ROADMAP_SECTION } from '../paths'
import { useRoadmapProjects } from '../useRoadmapProjects'

const REFRESH_MS = 30_000
/** How many more are listed at a time. */
const MORE = 100

/** At `/milestones/none`: a project's in its place, with its menu beside it, else every project's, or those chosen on the roadmap. */
export function NoMilestoneRoute() {
  const [params] = useSearchParams()
  const key = params.get(PROJECT_PARAM), { from } = filtersOf(params)
  if (key) return <InItsProject key={key} projectKey={key} />
  return (
    <AppShell breadcrumbs={[{ label: 'Roadmap', href: ROADMAP_HREF }, { label: NO_MILESTONE }]}>
      <main className="min-w-0 flex-1 overflow-y-auto bg-surface-1 pb-8"><Listed key={from?.join(' ')} from={from} /></main>
    </AppShell>
  )
}

function InItsProject({ projectKey }: { projectKey: string }) {
  const { project, place, read } = useProjectPlace(projectKey)
  const back = place ? sectionHref(place, ROADMAP_SECTION) : ROADMAP_HREF
  const nav = place ? placeNavOf(place, ROADMAP_SECTION) : null
  return (
    <AppShell
      breadcrumbs={[...placeHeadCrumbs(place, project?.name), { label: 'Roadmap', href: back }, { label: NO_MILESTONE }]}
      placeNav={nav} mobileHeader={nav ? <PlaceDrillMobileHeader nav={nav} backHref={back} title={NO_MILESTONE} /> : undefined}
    >
      <main className="min-w-0 flex-1 overflow-y-auto bg-surface-1 pb-8">
        {place?.notice}
        {project ? <Listed projectId={project.id} /> : read.error && isFinal(read.error) ? <NoSuchProject /> : <Loading />}
      </main>
    </AppShell>
  )
}

function Listed({ projectId, from }: { projectId?: string; from?: string[] }) {
  const [limit, setLimit] = useState(MORE)
  const { projects } = useRoadmapProjects()
  const query = useQuery(getNoMilestoneTasks, { projectId, from, limit }, { refetchInterval: REFRESH_MS, keepPreviousData: true })
  const read = useBackgroundRead(query, { what: 'The tasks', pollMs: REFRESH_MS })
  useLivePlan(projectId ? [projectId] : (projects ?? []).filter(p => !p.closedAt).map(p => p.id), () => { void query.refetch() })
  if (read.failedWithoutData) return <div className="px-6 py-6 max-lg:px-3">{read.nudge}</div>
  if (!query.data) return <Loading />
  return (
    <>
      {read.nudge && <div className="px-6 pt-2 max-lg:px-3">{read.nudge}</div>}
      <NoMilestoneList tasks={query.data} onMore={() => setLimit(limit + MORE)} />
    </>
  )
}

const Loading = () => <p className="px-6 py-6 text-small text-text-muted max-lg:px-3">Loading…</p>

/** The same words for one that isn't there and one the person can't see (access.md A3). */
const NoSuchProject = () => (
  <div className="space-y-2 px-6 py-6 max-lg:px-3">
    <h1 className="text-h2 font-medium text-text-primary">Nothing here</h1>
    <p className="text-body text-text-secondary">
      This project doesn't exist, or you can't see it. <Link to={ROADMAP_HREF} className={`rounded text-link hover:underline ${FOCUS_RING}`}>See every project's roadmap</Link>
    </p>
  </div>
)
