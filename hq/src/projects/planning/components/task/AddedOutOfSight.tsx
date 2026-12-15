import { useState } from 'react'
import { useBackgroundRead, type BackgroundQuery } from '@agenthix/ui/attention'
import { PersonAvatar } from '@agenthix/ui/people'
import { Button, Modal } from '@agenthix/ui/primitives'
import { useAttention } from '../../../../shared/components/AttentionDialog'
import { pressFailureAnd, tryAgain } from '../../../../shared/failureWords'
import type { OutOfSightAnswer } from '../../subtasks'
import { outOfSightWords } from '../marks'
import { useAskFirst } from '../useAskFirst'

type Added = OutOfSightAnswer['addedBy'][number]

/**
 * Who added what this person can't see to a task or a milestone, and how many, never which (access.md A16). Who plans its
 * project takes off what someone put right there; what is under another task comes off where it was added.
 */
export function AddedOutOfSight({ unseen, query, put, takeOff, readOnly = false, onClose }: {
  unseen: number
  query: BackgroundQuery & { data: OutOfSightAnswer | undefined }
  /** Where it was put: "under GROW-12", "on Spring sale". */
  put: string
  takeOff: (addedBy: string) => Promise<unknown>
  /** A released milestone: nothing comes off it, whoever asks. */
  readOnly?: boolean
  onClose: () => void
}) {
  const read = useBackgroundRead(query, { what: 'Who added them' })
  const attention = useAttention()
  const { ask, dialog } = useAskFirst()
  const [busy, setBusy] = useState(false)
  const answer = query.data

  const remove = async (by: Added): Promise<void> => {
    setBusy(true)
    try {
      await takeOff(by.addedBy)
      // Nothing is left to say once the last of them is off.
      if (by.count >= unseen) onClose()
    } catch (e) {
      attention.show({ title: 'They weren’t removed', text: pressFailureAnd(e, 'That did not work.'), ...tryAgain(e, () => void remove(by)) })
    } finally {
      setBusy(false)
    }
  }
  const askRemove = (by: Added) => ask({
    title: `Remove what ${by.name} added?`,
    description: `What ${by.name} put ${put} that you can't see is no longer part of it. It stays as it is in its own project. You couldn't put it back: you can't see it.`,
    confirmLabel: 'Remove', onConfirm: () => void remove(by),
  })
  return (
    <Modal open onClose={onClose} title={outOfSightWords(unseen)} maxWidth="max-w-md" closeLabel="Close">
      {read.failedWithoutData ? read.nudge : !answer ? <p className="text-small text-text-muted">Loading…</p> : (
        <ul className="divide-y divide-border-subtle">
          {answer.addedBy.map(by => (
            <li key={by.addedBy} className="flex min-h-11 items-center gap-2.5 py-2 first:pt-0 last:pb-0">
              {by.userId !== null
                ? <PersonAvatar person={{ userId: by.userId, name: by.name }} src={null} size="sm" />
                : <span aria-hidden className="size-6 shrink-0 rounded-full bg-chip" />}
              <span className="min-w-0 flex-1 text-body text-text-primary">{by.name} added {by.count}</span>
              {answer.mayRemove && !readOnly && by.removable && (
                <Button variant="secondary" size="sm" className="max-sm:min-h-11" disabled={busy} aria-label={`Remove what ${by.name} added`} onClick={() => askRemove(by)}>Remove</Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {dialog}
      {attention.dialog}
    </Modal>
  )
}
