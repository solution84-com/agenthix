import { useCallback, useRef } from 'react'
import {
  addFileComment, deleteFileComment, editFileComment, resolveFileComment, replyToFileComment, sendConversationMessage,
} from 'wasp/client/operations'
import type { CommentPart, CommentTarget } from '@agenthix/core'
import { useAttention } from '@agenthix/ui/primitives'
import { actionErrorText, clientIdFor } from '../../conversations/hooks/threadState'

/** A form's press: done, or its refusal in hq's words, for the form to say with Retry and keep the words. */
export type FormResult = { ok: true } | { ok: false; words: string }

/**
 * A person's comment actions (the unit's comments spec, section 11; *Screens*, failures). Add and a reply say a
 * failure on their own form, keeping the words (as a message box does); Resolve, Edit and Delete are presses, so a
 * failure is the attention dialog with Try again. Each reads the file's comments again after it worked; a re-read that
 * fails afterwards never reads as the action failing.
 */
export function useCommentActions(file: CommentTarget | null, refetch: () => unknown) {
  const attention = useAttention()
  const replyAttempt = useRef<{ text: string; id: string } | null>(null)
  const after = useCallback(() => { void Promise.resolve(refetch()).catch(() => {}) }, [refetch])

  const form = useCallback(async (run: () => Promise<unknown>): Promise<FormResult> => {
    try {
      await run()
    } catch (err) {
      // No words of hq's own: the form says only that it did not save.
      return { ok: false, words: actionErrorText(err, '') }
    }
    after()
    return { ok: true }
  }, [after])

  const press = useCallback(async (title: string, run: () => Promise<unknown>): Promise<boolean> => {
    try {
      await run()
    } catch (err) {
      attention.show({ title, text: actionErrorText(err), retry: () => void press(title, run) })
      return false
    }
    after()
    return true
  }, [after, attention])

  return {
    dialog: attention.dialog,
    add: (part: CommentPart, says: string, fromPage: boolean, fingerprint?: string) =>
      form(() => addFileComment({ file: file!, part, says, ...(fromPage ? { fromPage: true } : {}), ...(fingerprint ? { fingerprint } : {}) })),
    edit: (commentId: string, says: string) => form(() => editFileComment({ commentId, says })),
    remove: (commentId: string) => press('The comment was not deleted', () => deleteFileComment({ commentId })),
    resolve: (commentId: string) => press('The comment was not resolved', () => resolveFileComment({ commentId })),
    /**
     * A reply in the thread: to the conversation chosen, as a message carrying the comment (sent again with the same
     * client message id, so Retry never posts it twice); with none, it stays on the comment.
     */
    reply: (commentId: string, says: string, conversationId: string | null) => form(async () => {
      if (!conversationId) return replyToFileComment({ commentId, says })
      replyAttempt.current = clientIdFor(replyAttempt.current, `${conversationId}\n${commentId}\n${says}`)
      await sendConversationMessage({ conversationId, clientMessageId: replyAttempt.current.id, text: says, replyTo: commentId })
      replyAttempt.current = null
    }),
  }
}
