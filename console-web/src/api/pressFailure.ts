import { isFinal } from '@agenthix/ui/attention'
import { ApiError } from './client'

export type PressFailure = { title: string; text: string; retry?: () => void }
/** For a press that may have been carried out all the same: what is not known, and what may still happen. */
export type NotKnown = { title: string; text: string }

/** No answer came, from the machine or from the Fleet Console itself, so whether the press was carried out isn't known. */
export const outcomeUnknown = (err: unknown): boolean => err instanceof ApiError && (err.code === 'no_answer' || err.status === 0)

/** What a press that failed says: `title`, what did not happen; why; and Try again, unless the answer is final. */
export function pressFailure(title: string, err: unknown, retry: () => void, notKnown?: NotKnown): PressFailure {
  const why = err instanceof Error ? err.message : String(err)
  if (notKnown && outcomeUnknown(err)) return { title: notKnown.title, text: `${why} ${notKnown.text}`, retry }
  return { title, text: why, ...(isFinal(err) ? {} : { retry }) }
}
