import { getMilestoneActivity, useQuery } from 'wasp/client/operations'
import type { DescriptionEdit } from '../../../components/TaskTextFields'
import { lastDescriptionEdit } from '../../../components/useDescriptionEdit'
import type { MilestoneActivityRow } from '../../milestoneActivityRead'

/**
 * Who last wrote a milestone's description, and when, for its header — as a task's: its newest edit in the milestone's
 * Activity (the newest page, which the Activity section reads too), or, with none there, its making ("written").
 */
export function milestoneDescriptionEdit(rows: readonly MilestoneActivityRow[] | undefined): DescriptionEdit | null {
  const edited = lastDescriptionEdit(rows as Parameters<typeof lastDescriptionEdit>[0])
  if (edited) return edited
  const made = rows?.find(r => r.kind === 'CREATED')
  return made ? { at: made.createdAt, by: made.name ?? 'HQ', how: 'written' } : null
}

export function useMilestoneDescriptionEdit(milestoneId: string): { edited: DescriptionEdit | null; readAgain: () => void } {
  const { data, refetch } = useQuery(getMilestoneActivity, { milestoneId })
  return { edited: milestoneDescriptionEdit(data?.rows), readAgain: () => { void refetch() } }
}
