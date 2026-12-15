import { useState } from 'react'
import { BookmarkPlus } from 'lucide-react'
import { Tooltip } from '@agenthix/ui/primitives'
import { getTask } from 'wasp/client/operations'
import { offerComment } from '../../projects/commentDraft'
import { threadLine, type ThreadNudges } from '../hooks/useThreadNudges'
import { refusalText } from '../../shared/refusal'
import { ANSWER_ICON } from './ListenButton'

/** What a task's conversation offers each message: its words in the task's comment box. */
export type SaveToTask = (text: string) => Promise<void>

/**
 * *Save to the task* (tasks.md T18): in a task's conversation, a message — the person's or the agent's — goes in the
 * task's comment box, which opens with it, for the person to read, change and post as their own. Nothing is posted.
 */
export function SaveToTaskButton({ text, onSave }: { text: string; onSave: SaveToTask }) {
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await onSave(text)
    } catch {
      // The thread says so (`saveToTask`).
    } finally {
      setBusy(false)
    }
  }
  return (
    <Tooltip label="Save to the task" side="top">
      <button type="button" aria-label="Save to the task" disabled={busy || !text.trim()} onClick={() => void save()} className={ANSWER_ICON}>
        <BookmarkPlus size={16} aria-hidden />
      </button>
    </Tooltip>
  )
}

/** Puts the words in the task's comment box and opens it there; a task that can't be opened is a line in the thread, with Try again. */
export function saveToTask(taskId: string, push: ThreadNudges['push'], clear: ThreadNudges['clear'], open: (path: string) => void) {
  const show = async (): Promise<void> => {
    try {
      const task = await getTask({ taskId })
      if (!task) throw new Error('The task was not found.')
      clear('save-to-task')
      open(`/tasks/${task.project.key}-${task.number}?tab=comments`)
    } catch (err) {
      push({ key: 'save-to-task', text: threadLine("It is in the task's comment box, and the task could not be opened", refusalText(err)), retry: () => void show().catch(() => undefined) })
      throw err
    }
  }
  return async (text: string): Promise<void> => {
    offerComment(taskId, text)
    await show()
  }
}
