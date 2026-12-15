import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useQuery, getProjects, getUserSettings, getProducts, getPrograms, getProjectCards, getProjectSpaces } from 'wasp/client/operations'
import { Button } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { NoExecutionSiteNotice, useNoExecutionSite } from '../../shared/components/NoExecutionSiteNotice'
import { NewProjectDialog } from '../screen/NewProjectDialog'
import { ProjectCardsView, type ProjectRow } from '../screen/ProjectCardsView'
import { OtherProjects } from '../screen/OtherProjects'
import { spaceOfProjects, type ProjectSpaceRow } from '../screen/projectGroups'

/**
 * The Projects page: the projects the person is in, and the others whose tasks they see, as cards grouped by space
 * (spaces screens N22). Boards, Workspaces and Routines across every project are rail places of their own.
 */
export function ProjectsPage() {
  const projectsQuery = useQuery(getProjects)
  const { data: projectData, isLoading } = projectsQuery
  const read = useBackgroundRead(projectsQuery, { what: 'The projects' })
  const { data: products } = useQuery(getProducts)
  const { data: programs } = useQuery(getPrograms)
  const spacesQuery = useQuery(getProjectSpaces)
  const spacesRead = useBackgroundRead(spacesQuery, { what: 'The spaces of your projects' })
  const { data: cardLines } = useQuery(getProjectCards)
  const { data: mySettings } = useQuery(getUserSettings)
  const noSite = useNoExecutionSite()
  const isOrgAdmin = (mySettings as { role?: string } | undefined)?.role === 'ADMIN'
  const [showNew, setShowNew] = useState(false)

  const projects: ProjectRow[] = projectData ?? []
  const lineOf = new Map((cardLines?.cards ?? []).map(c => [c.projectId, c]))
  const spaceOf = spacesQuery.data ? spaceOfProjects(spacesQuery.data as ProjectSpaceRow[]) : undefined

  return (
    <AppLayout
      breadcrumbs={[{ label: 'Projects' }]}
      title="Projects"
      subtitle="The projects you are in, and others whose tasks you can see"
      action={
        <span title={noSite ? 'No Execution Site is connected, so there is nowhere to keep a project.' : undefined}>
          <Button leadingIcon={<Plus size={14} aria-hidden />} disabled={noSite} onClick={() => setShowNew(true)}>New project</Button>
        </span>
      }
    >
      <div className="px-4 lg:px-8 py-6 space-y-6 overflow-y-auto">
        <NoExecutionSiteNotice />
        {!read.failedWithoutData && read.nudge}
        {projectData && spacesRead.nudge}
        <ProjectCardsView
          projects={projects}
          products={(products ?? []) as { id: string; name: string }[]}
          programs={(programs ?? []) as { id: string; name: string }[]}
          lineOf={lineOf}
          isLoading={isLoading}
          failure={read.failedWithoutData ? read.nudge : undefined}
          spaceOf={spaceOf}
        />
        {isOrgAdmin && projectData && <OtherProjects shownIds={new Set(projects.map(p => p.id))} />}
      </div>
      <NewProjectDialog open={showNew} onClose={() => setShowNew(false)} />
    </AppLayout>
  )
}
