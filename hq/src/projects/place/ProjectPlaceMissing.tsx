import { useRef } from 'react'
import { useParams } from 'react-router'
import { useQuery, getProjectPreview, getProjectFacts, getUserSettings } from 'wasp/client/operations'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import type { ProjectPreviewData } from '@agenthix/ui/people'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { ProjectPreviewPage } from './ProjectPreviewPage'
import { ProjectFactsPage } from './ProjectFactsPage'
import type { ProjectFact } from '../screen/TakeOver'

/**
 * A project screen while its project loads, or when there is none the person can see. An open project the
 * person has not joined is not missing: it shows a preview with Join (every screen reviewed spec §3, People). To an
 * org admin, a project they are not in and cannot preview shows its facts and the take-over (spaces spec S9b, N21a).
 */
export function ProjectPlaceMissing({ loading }: { loading: boolean }) {
  const { key } = useParams<{ key: string }>()
  const query = useQuery(getProjectPreview, key ? { key } : undefined, { enabled: !loading && !!key })
  const { data, isLoading } = query
  const read = useBackgroundRead(query, { what: 'The project' })
  const preview = data as ProjectPreviewData | undefined
  const { data: mySettings } = useQuery(getUserSettings)
  const isOrgAdmin = (mySettings as { role?: string } | undefined)?.role === 'ADMIN'
  // A final answer is kept while the preview is read again with no answer yet (a failed press re-reads it): the facts
  // page stays drawn, and with it a dialog it shows, rather than "Loading…" for a moment in its place.
  const finalFor = useRef<string | null>(null)
  if (key && query.error && isFinal(query.error)) finalFor.current = key
  else if (query.data !== undefined || (query.error && !isFinal(query.error))) finalFor.current = null
  const hidden = !!key && finalFor.current === key
  const factsQuery = useQuery(getProjectFacts, key ? { key } : undefined, { enabled: hidden && isOrgAdmin })
  const fact = factsQuery.data as ProjectFact | undefined
  const factsRead = useBackgroundRead(factsQuery, { what: 'The project' })
  if (preview && !preview.isMember) return <ProjectPreviewPage preview={preview} />
  if (hidden && isOrgAdmin && fact) return <ProjectFactsPage fact={fact} />

  const waiting = loading || (isLoading && !!key) || (hidden && isOrgAdmin && factsQuery.isLoading)
  // Only a final answer (404 and the like) says not found; any other failure is the nudge, with Try again.
  const factsUnread = !waiting && hidden && isOrgAdmin && factsRead.failedWithoutData && !isFinal(factsQuery.error)
  const unread = (!waiting && read.failedWithoutData && !isFinal(query.error)) || factsUnread
  return (
    <AppLayout breadcrumbs={[{ label: 'Projects', href: '/projects' }, { label: waiting ? '…' : unread ? 'Project' : 'Not found' }]}>
      <div className="flex h-full items-center justify-center">
        {unread ? (factsUnread ? factsRead.nudge : read.nudge) : <span className="text-body text-text-muted">{waiting ? 'Loading…' : 'Project not found'}</span>}
      </div>
    </AppLayout>
  )
}
