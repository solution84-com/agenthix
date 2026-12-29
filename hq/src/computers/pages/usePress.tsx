import { useState, type ReactNode } from 'react'
import { ThreadFailure } from '../../conversations/components/ThreadFailure'
import { pressFailureWords, tryAgain } from '../../shared/failureWords'

type Failure = { title: string; words: string; retry?: () => void }

/**
 * A press about a Computer. One that failed says `title`, what did not happen, and why, with Try again unless HQ's
 * answer is final: as the dialog, or in a conversation as a line of its thread. Render `failure` once.
 */
export function usePress(): { busy: boolean; press: (title: string, work: () => Promise<unknown>) => Promise<boolean>; failure: ReactNode } {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<Failure | null>(null)
  const press = async (title: string, work: () => Promise<unknown>): Promise<boolean> => {
    setFailed(null)
    setBusy(true)
    try {
      await work()
      return true
    } catch (err) {
      setFailed({ title, words: pressFailureWords(err), ...tryAgain(err, () => void press(title, work)) })
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, press, failure: <ThreadFailure text={failed?.words} title={failed?.title ?? ''} retry={failed?.retry} onClose={() => setFailed(null)} /> }
}
