import { useQuery, getTaskActivity } from 'wasp/client/operations'
import type { DescriptionEdit } from './TaskTextFields'
import { retryUnlessDenied } from '../place/retryUnlessDenied'
import type { TaskCreator } from '../taskCreator'

type Row = { kind: string; name: string | null; createdAt: string | Date; detail: { fields?: unknown } }

/** The newest change to the description among the rows given (newest first); null where none of them is one. */
export function lastDescriptionEdit(rows: readonly Row[] | undefined): DescriptionEdit | null {
  const row = rows?.find(r => r.kind === 'EDITED' && Array.isArray(r.detail?.fields) && r.detail.fields.includes('description'))
  return row ? { at: row.createdAt, by: row.name ?? 'HQ', how: 'edited' } : null
}

/** With no edit known, the description is as the task was made: when, and by whom ("You" for the reader's own). */
export function writtenBy(madeAt: string | Date | undefined, creator: TaskCreator | null | undefined, readerId: string | undefined): DescriptionEdit | null {
  if (!madeAt || !creator) return null
  return { at: madeAt, by: !creator.viaConnection && creator.userId && creator.userId === readerId ? 'You' : creator.name, how: 'written' }
}

/**
 * When the description was last changed and by whom, read from the task's Activity (its newest page, which the Activity
 * tab reads too). An older change than that page holds is not looked for: the card then says "Description" alone.
 * `readAgain` reads it again: after a save, and when the plan changes under the page (an agent may have rewritten it).
 */
export function useDescriptionEdit(taskId: string | undefined): { edited: DescriptionEdit | null; readAgain: () => void } {
  const { data, refetch } = useQuery(getTaskActivity, { taskId: taskId ?? '' }, { enabled: !!taskId, retry: retryUnlessDenied })
  return { edited: lastDescriptionEdit(data as Row[] | undefined), readAgain: () => { void refetch() } }
}
