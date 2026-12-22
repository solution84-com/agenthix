import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { PlaceDrillMobileHeader } from '../../../places/components/PlaceDrillMobileHeader'
import { placeNavOf } from '../../../places/placeNav'
import { sectionHref } from '../../../places/placeSections'
import { AppShell } from '../../../shared/layouts/AppShell'
import { ProjectPlaceMissing } from '../../place/ProjectPlaceMissing'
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
  if (!project && read.error) return <ProjectPlaceMissing read={read} projectKey={projectKey} />
  const back = place ? sectionHref(place, ROADMAP_SECTION) : ROADMAP_HREF
  const nav = place ? placeNavOf(place, ROADMAP_SECTION) : null
  return (
    <AppShell
      breadcrumbs={[...placeHeadCrumbs(place, project?.name), { label: 'Roadmap', href: back }, { label: title }]}
      placeNav={nav} mobileHeader={nav ? <PlaceDrillMobileHeader nav={nav} backHref={back} title={title} /> : undefined}
    >
      <main className="min-w-0 flex-1 overflow-y-auto bg-surface-1 pb-8">
        {place?.notice}
        {project ? list({ projectId: project.id }) : <ListLoading />}
      </main>
    </AppShell>
  )
}

export const ListLoading = () => <p className="px-6 py-6 text-small text-text-muted max-lg:px-3">Loading…</p>
