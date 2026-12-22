import { Navigate, useParams } from 'react-router'
import { useQuery, getProject } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { RecordNotFoundPage } from '../../notFound/RecordNotFoundPage'
import { listedUnder, saysNotFound } from '../../notFound/notFoundWords'

/**
 * An owner's Files address keeps working for links: it opens the place with the Files tool, the project's, or the
 * person's own space (every screen reviewed spec §3).
 */
export function FilesPage() {
  const { ownerType, ownerId } = useParams<{ ownerType: string; ownerId: string }>()
  const isProject = ownerType === 'project'
  const query = useQuery(getProject, isProject && ownerId ? { projectId: ownerId } : undefined, { enabled: isProject })
  const read = useBackgroundRead(query, { what: 'The project' })
  const project = query.data
  if (!isProject) return <Navigate to="/chat?tool=files" replace />
  if (!project && saysNotFound(query.error)) return <RecordNotFoundPage kind="project" />
  if (read.failedWithoutData) return <AppLayout breadcrumbs={[listedUnder('project')]}>{read.nudge}</AppLayout>
  const key = project?.key
  if (!key) return <p className="px-6 py-6 text-body text-text-muted">Loading…</p>
  return <Navigate to={`/projects/${key}?tool=files`} replace />
}
