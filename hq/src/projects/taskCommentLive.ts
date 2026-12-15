/**
 * Where a comment is shown as it is written and changed (access.md A8): an open one to whoever sees the tasks
 * (`plan:<task>`), any other only to who sees the work (`task:<task>`). A reply is as closed as its topic, as it is read.
 */

/** A comment was changed, removed, resolved or reopened. hq's own pages': the client protocol doesn't have it. */
export const TASK_COMMENT_CHANGED = 'taskCommentChanged'
export type TaskCommentChangedEvent = { taskId: string; commentId: string }

/** What hq writes as a comment to carry a tool request or its denial: a record of the run, not someone commenting. */
export const isRunMarker = (content: string): boolean => /^__MANIFEST_[A-Z]+__/.test(content)

type Kept = { open: boolean; parentId: string | null; parent: { open: boolean } | null }

export const isOpenToAll = (c: Kept): boolean => c.open && (c.parentId === null || c.parent?.open === true)

export const commentRoom = (c: Kept & { taskId: string }): string => (isOpenToAll(c) ? `plan:${c.taskId}` : `task:${c.taskId}`)

type Rooms = { to(room: string): { emit(event: string, data: TaskCommentChangedEvent): void } }

/** Tells the screens that may read the comment: ids only, and each reads the comments again. */
export function taskCommentChanged(c: Kept & { id: string; taskId: string }): void {
  const io = (globalThis as { __wasp_io__?: Rooms }).__wasp_io__
  io?.to(commentRoom(c)).emit(TASK_COMMENT_CHANGED, { taskId: c.taskId, commentId: c.id })
}
