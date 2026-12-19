import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { isFinal } from '@agenthix/ui/attention'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { PlaceDrillMobileHeader } from '../../../places/components/PlaceDrillMobileHeader'
import { placeNavOf } from '../../../places/placeNav'
import { sectionHref } from '../../../places/placeSections'
import { AppShell } from '../../../shared/layouts/AppShell'
import { placeHeadCrumbs } from '../../place/placeHeadCrumbs'
import { useProjectPlace } from '../../place/useProjectPlace'
import { filtersOf, PROJECT_PARAM, ROADMAP_HREF, ROADMAP_SECTION } from '../paths'

/** Whose tasks a list is of: one project's, or those of the projects chosen on the roadmap, or of every one. */
export interface ListOf { projectId?: string; from?: string[] }

/** A list the roadmap opens that is no milestone's: a project's in its place, with its menu beside it, else every project's, or those chosen on the roadmap. */
export function PlanListRoute({ title, list }: { title: string; list: (of: ListOf) => ReactNode }) {
  const [params] = useSearchParams()
  const key = params.get(PROJECT_PARAM), { from } = filtersOf(params)
  if (key) return <InItsProject key={key} projectKey={key} title={title} list={list} />
  return (
    <AppShell breadcrumbs={[{ label: 'Roadmap', href: ROADMAP_HREF }, { label: title }]}>
      <main className="min-w-0 flex-1 overflow-y-auto bg-surface-1 pb-8" key={from?.join(' ')}>{list({ from })}</main>
    </AppShell>
  )
}

function InItsProject({ projectKey, title, list }: { projectKey: string; title: string; list: (of: ListOf) => ReactNode }) {
  const { project, place, read } = useProjectPlace(projectKey)
  const back = place ? sectionHref(place, ROADMAP_SECTION) : ROADMAP_HREF
  const nav = place ? placeNavOf(place, ROADMAP_SECTION) : null
  return (
    <AppShell
      breadcrumbs={[...placeHeadCrumbs(place, project?.name), { label: 'Roadmap', href: back }, { label: title }]}
      placeNav={nav} mobileHeader={nav ? <PlaceDrillMobileHeader nav={nav} backHref={back} title={title} /> : undefined}
    >
      <main className="min-w-0 flex-1 overflow-y-auto bg-surface-1 pb-8">
        {place?.notice}
        {project ? list({ projectId: project.id }) : read.error && isFinal(read.error) ? <NoSuchProject /> : <ListLoading />}
      </main>
    </AppShell>
  )
}

export const ListLoading = () => <p className="px-6 py-6 text-small text-text-muted max-lg:px-3">Loading…</p>

/** The same words for one that isn't there and one the person can't see (access.md A3). */
const NoSuchProject = () => (
  <div className="space-y-2 px-6 py-6 max-lg:px-3">
    <h1 className="text-h2 font-medium text-text-primary">Nothing here</h1>
    <p className="text-body text-text-secondary">
      This project doesn't exist, or you can't see it. <Link to={ROADMAP_HREF} className={`rounded text-link hover:underline ${FOCUS_RING}`}>See every project's roadmap</Link>
    </p>
  </div>
)
