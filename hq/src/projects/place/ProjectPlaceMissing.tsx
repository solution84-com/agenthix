import { useRef } from 'react'
import { useParams } from 'react-router'
import { useQuery, getProjectFacts, getUserSettings } from 'wasp/client/operations'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { ProjectFactsPage } from './ProjectFactsPage'
import type { ProjectFact } from '../screen/TakeOver'
import { NotFound } from '../../notFound/NotFound'
import { noRecord } from '../../notFound/notFoundWords'

/** The read of the project its page made (`useProjectPlace`): what it answered, or why it didn't. */
export type ProjectRead = { data: unknown; error: unknown; isLoading: boolean; dataUpdatedAt: number; refetch: () => unknown }

/**
 * A project screen while its project loads, or when there is none the person can see. One that is open to them is not
 * missing: they have its tasks (adr-0232). To an org admin, a project they can't see shows its facts and the take-over
 * (spaces spec S9b, N21a). It is handed the page's own read and makes none: a second reader of a failed query starts it
 * again, the page then waits for that, and neither ever ends. With no read, the page is only waiting.
 */
export function ProjectPlaceMissing({ read: query, projectKey }: { read?: ProjectRead; /** Its key, where the address has it in its query. */ projectKey?: string }) {
  const params = useParams<{ key: string }>()
  const key = projectKey ?? params.key
  const read = useBackgroundRead(query ?? { data: undefined, error: null, dataUpdatedAt: 0, refetch: () => undefined }, { what: 'The project' })
  const { data: mySettings } = useQuery(getUserSettings)
  const isOrgAdmin = (mySettings as { role?: string } | undefined)?.role === 'ADMIN'
  // A final answer is kept while the project is read again with no answer yet (a failed press re-reads it): the facts
  // page stays drawn, and with it a dialog it shows, rather than "Loading…" for a moment in its place.
  const finalFor = useRef<string | null>(null)
  if (key && query?.error && isFinal(query.error)) finalFor.current = key
  else if (query && (query.data !== undefined || (query.error && !isFinal(query.error)))) finalFor.current = null
  const hidden = !!key && finalFor.current === key
  const factsQuery = useQuery(getProjectFacts, key ? { key } : undefined, { enabled: hidden && isOrgAdmin })
  const fact = factsQuery.data as ProjectFact | undefined
  const factsRead = useBackgroundRead(factsQuery, { what: 'The project' })
  if (hidden && isOrgAdmin && fact) return <ProjectFactsPage fact={fact} />

  const waiting = !query || query.isLoading || (hidden && isOrgAdmin && factsQuery.isLoading)
  // Only a final answer (404 and the like) says not found; any other failure is the nudge, with Try again.
  const factsUnread = !waiting && hidden && isOrgAdmin && factsRead.failedWithoutData && !isFinal(factsQuery.error)
  const unread = (!waiting && read.failedWithoutData && !isFinal(query?.error)) || factsUnread
  return (
    <AppLayout breadcrumbs={[{ label: 'Projects', href: '/projects' }, { label: waiting ? '…' : unread ? 'Project' : 'Not found' }]}>
      {!waiting && !unread ? <NotFound words={noRecord('project', key)} /> : (
        <div className="flex h-full items-center justify-center">
          {unread ? (factsUnread ? factsRead.nudge : read.nudge) : <span className="text-body text-text-muted">Loading…</span>}
        </div>
      )}
    </AppLayout>
  )
}
