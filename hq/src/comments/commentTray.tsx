import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { COMMENT_CAPS, type CommentTarget } from '@agenthix/core'

/** A comment put in the message box by Send to chat: "1 · Starter price". */
export type TrayComment = { id: string; n: number; name: string }

export type CommentTray = {
  comments: readonly TrayComment[]
  add: (comment: TrayComment) => void
  remove: (id: string) => void
  clear: () => void
  /** A comment chip pressed in a sent message: Comments mode at that comment, its part outlined, when it is on the open file. */
  openComment?: (commentId: string, on: CommentTarget) => boolean
}

/**
 * The comments waiting in the pinned chat's message box (the unit's comments spec, section 6, *Send to chat*). Given
 * only around the full-screen view's pinned chat, so only that box takes them; the dock's box, covered by the view,
 * never does. Absent, a message box carries no comments, as before.
 */
export const CommentTrayContext = createContext<CommentTray | null>(null)

export function useCommentTray(): CommentTray | null {
  return useContext(CommentTrayContext)
}

/** The tray's state, held by the view so the chips outlast switching between Comments and Chat. */
export function useTrayState(openComment?: CommentTray['openComment']): CommentTray {
  const [comments, setComments] = useState<TrayComment[]>([])
  const add = useCallback((c: TrayComment) => setComments(list => (list.some(x => x.id === c.id) || list.length >= COMMENT_CAPS.perMessage ? list : [...list, c])), [])
  const remove = useCallback((id: string) => setComments(list => list.filter(c => c.id !== id)), [])
  const clear = useCallback(() => setComments([]), [])
  return useMemo(() => ({ comments, add, remove, clear, openComment }), [comments, add, remove, clear, openComment])
}
