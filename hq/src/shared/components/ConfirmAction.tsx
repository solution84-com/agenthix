import { useEffect, useState } from 'react'
import { AttentionDialog, ConfirmDialog, type AttentionAction, type ConfirmDialogProps } from '@agenthix/ui/primitives'
import { pressFailureWords, tryAgain } from '../failureWords'

export type ConfirmActionProps<T> = Omit<ConfirmDialogProps, 'open' | 'busy' | 'onConfirm' | 'onCancel'> & {
  /** What the confirm does. */
  act: () => Promise<T>
  /** The failure's title, "It was not deleted". */
  failedTitle: string
  /** What is said of a failure that brings no words of its own. */
  fallback?: string
  /** A way on that a failure offers besides Try again, "Turn off what uses it". */
  failureActions?: (error: unknown) => AttentionAction[]
  /** After it worked; `onClose` when not given. */
  onDone?: (result: T) => void
  /** Cancelled, or the failure was closed: the caller stops drawing this. */
  onClose: () => void
}

type Step = { at: 'asking' | 'acting' | 'again' | 'over' } | { at: 'failed'; error: unknown }

/**
 * A confirm dialog and what it does (handlers 2 and 1): draw it while the question is open. When the action fails, the
 * question closes and the failure is said once, with Try again where trying again can help; Try again acts at once,
 * without asking the same question twice.
 */
export function ConfirmAction<T>({ act, failedTitle, fallback, failureActions, onDone, onClose, ...question }: ConfirmActionProps<T>) {
  const [step, setStep] = useState<Step>({ at: 'asking' })
  // The failure's dialog closes before its Try again runs, so the caller is told only when nothing followed the close.
  useEffect(() => { if (step.at === 'over') onClose() }, [step.at]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (at: 'acting' | 'again') => {
    setStep({ at })
    let result: T
    try {
      result = await act()
    } catch (error) {
      setStep({ at: 'failed', error })
      return
    }
    if (onDone) onDone(result)
    else onClose()
  }

  return (
    <>
      <ConfirmDialog {...question} open={step.at === 'asking' || step.at === 'acting'} busy={step.at === 'acting'} onConfirm={() => void run('acting')} onCancel={onClose} />
      <AttentionDialog
        attention={step.at !== 'failed' ? null : {
          title: failedTitle, text: pressFailureWords(step.error, fallback), actions: failureActions?.(step.error),
          ...tryAgain(step.error, () => void run('again')),
        }}
        onClose={() => setStep({ at: 'over' })}
      />
    </>
  )
}
