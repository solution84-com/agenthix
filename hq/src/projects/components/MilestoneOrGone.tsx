import { useEffect } from 'react'
import { Navigate } from 'react-router'
import { getMilestoneByKey, useQuery } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { NotFound } from '../../notFound/NotFound'
import { noRecord, saysNotFound } from '../../notFound/notFoundWords'
import { milestoneHref } from '../planning/components/links'
import { retryUnlessDenied } from '../place/retryUnlessDenied'

/**
 * No task has this key that the person can see. Tasks and milestones share a project's one sequence (records.md RM12), so
 * a milestone's key typed or linked as a task's opens the milestone; one they can't see reads as any other missing key.
 */
export function MilestoneOrGone({ taskKey, onMissing }: { taskKey: string; /** Told once it is neither, for the page's breadcrumb. */ onMissing?: () => void }) {
  const query = useQuery(getMilestoneByKey, { milestoneKey: taskKey }, { retry: retryUnlessDenied })
  const read = useBackgroundRead(query, { what: taskKey })
  const missing = !query.data && saysNotFound(query.error)
  useEffect(() => { if (missing) onMissing?.() }, [missing, onMissing])
  if (query.data) return <Navigate to={milestoneHref(query.data.key)} replace />
  if (missing) return <NotFound words={noRecord('task', taskKey)} />
  if (read.failedWithoutData) return <div className="px-4 py-4">{read.nudge}</div>
  return <p className="px-6 py-4 text-small text-text-muted max-sm:px-3">Loading…</p>
}
