import { useState, type ReactNode } from 'react'
import { useAction, addTaskComment, editTaskComment, removeTaskComment, reopenTaskTopic, resolveTaskTopic } from 'wasp/client/operations'
import { toast } from '@agenthix/ui/attention'
import { ConfirmDialog, copyText, COPY_FAILED_WORDS } from '@agenthix/ui/primitives'
import { useAttention } from '../../../shared/components/AttentionDialog'
import { pressFailureAnd, tryAgain } from '../../../shared/failureWords'

export interface CommentActs {
  /** Each rejects when it wasn't kept, having said why, so the words stay in their box. */
  add: (content: string, mentions: string[], parentId?: string) => Promise<void>
  edit: (commentId: string, content: string, mentions: string[]) => Promise<void>
  resolve: (commentId: string, resolved: boolean) => void
  askRemove: (commentId: string, topic: boolean) => void
  copyLink: (commentId: string) => void
  /** One of them is being done. */
  busy: boolean
  dialogs: ReactNode
}

/** What is done with a task's comments (tasks.md T12 to T16). A failure opens the attention dialog with Try again; one that is kept just appears. */
export function useCommentActs(taskId: string, taskKey: string): CommentActs {
  const add = useAction(addTaskComment), edit = useAction(editTaskComment), remove = useAction(removeTaskComment)
  const resolve = useAction(resolveTaskTopic), reopen = useAction(reopenTaskTopic)
  const attention = useAttention()
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<{ commentId: string; topic: boolean } | null>(null)

  const run = async (title: string, work: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    try {
      await work()
    } catch (err) {
      attention.show({ title, text: pressFailureAnd(err, 'That did not work.'), ...tryAgain(err, () => void run(title, work).catch(() => undefined)) })
      throw err
    } finally {
      setBusy(false)
    }
  }
  const press = (title: string, work: () => Promise<unknown>) => void run(title, work).catch(() => undefined)
  // What was written is sent again from its own box, which still holds it: a Try again in the dialog would leave it there.
  const keep = async (title: string, work: () => Promise<unknown>): Promise<void> => {
    try {
      await work()
    } catch (err) {
      attention.show({ title, text: pressFailureAnd(err, 'That did not work.', 'What you wrote is still in the box.') })
      throw err
    }
  }
  return {
    add: (content, mentions, parentId) => keep(parentId ? 'Could not add the reply' : 'Could not add the comment', () => add({ taskId, content, mentions, ...(parentId ? { parentId } : {}) })),
    edit: (commentId, content, mentions) => keep('The comment wasn’t changed', () => edit({ commentId, content, mentions })),
    resolve: (commentId, resolved) => press(resolved ? 'The topic wasn’t resolved' : 'The topic wasn’t reopened', () => (resolved ? resolve : reopen)({ commentId })),
    askRemove: (commentId, topic) => setRemoving({ commentId, topic }),
    copyLink: commentId => void copyText(`${window.location.origin}/tasks/${taskKey}?tab=comments&comment=${commentId}`)
      .then((ok) => { if (ok) toast('Link copied'); else attention.show({ text: COPY_FAILED_WORDS }) }),
    busy,
    dialogs: (
      <>
        <ConfirmDialog
          open={!!removing} title={removing?.topic ? 'Remove this topic?' : 'Remove this reply?'} description="It is gone for everyone, and can’t be brought back." confirmLabel="Remove" destructive
          onCancel={() => setRemoving(null)} onConfirm={() => { const { commentId } = removing!; setRemoving(null); press('The comment wasn’t removed', () => remove({ commentId })) }}
        />
        {attention.dialog}
      </>
    ),
  }
}
