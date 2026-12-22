import type { TaskCommentListItem } from '@agenthix/core'

/** Whether a comment is the marker hq writes when a run waits for approval: the task's *Now* shows the request itself. */
export const isManifestApprovalComment = (content: string): boolean => content.startsWith('__MANIFEST_APPROVAL__:')

/** A comment as the page draws it: who wrote it by name, and, where an agent wrote it for a person, whose request it was. */
export type Said = TaskCommentListItem & { agentName: string | null; agentHandle: string | null; agentFor: string | null }

/** A task's comments as the tab shows them: the run's approval markers left out, which the task's *Now* shows. */
export function shownComments(comments: readonly TaskCommentListItem[]): Said[] {
  return comments.filter(c => !isManifestApprovalComment(c.content)).map(c => ({
    ...c, agentName: c.agent?.name ?? null, agentHandle: c.agent?.handle ?? null,
    agentFor: c.authorType === 'AGENT' && c.open && c.userName ? (c.userName === 'You' ? 'you' : c.userName) : null,
  }))
}
