import { Navigate } from 'react-router'
import { getMilestoneByKey, useQuery } from 'wasp/client/operations'
import { milestoneHref } from '../planning/components/links'
import { retryUnlessDenied } from '../place/retryUnlessDenied'
import { TaskGone } from './TaskDeleteDialog'

/**
 * No task has this key that the person can see. Tasks and milestones share a project's one sequence (records.md RM12), so
 * a milestone's key typed or linked as a task's opens the milestone; one they can't see reads as any other missing key.
 */
export function MilestoneOrGone({ taskKey, onBack }: { taskKey: string; onBack: () => void }) {
  const { data, isLoading } = useQuery(getMilestoneByKey, { milestoneKey: taskKey }, { retry: retryUnlessDenied })
  if (data) return <Navigate to={milestoneHref(data.key)} replace />
  return isLoading ? <p className="px-6 py-4 text-small text-text-muted max-sm:px-3">Loading…</p> : <TaskGone onBack={onBack} />
}
