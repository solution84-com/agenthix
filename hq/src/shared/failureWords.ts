import { failureWords, isFinal } from '@agenthix/ui/attention'

/** What a failed press says in hq: "HQ did not answer.", "Something went wrong in HQ.", or HQ's own words. */
export const pressFailureWords = (error: unknown, fallback?: string): string => failureWords(error, 'HQ', fallback)

const NOTHING_CHANGED = 'Nothing was changed.'

/** The same as whole sentences, then `after`, said once: HQ's own words often end with it. */
export function pressFailureAnd(error: unknown, fallback?: string, after: string = NOTHING_CHANGED): string {
  const said = pressFailureWords(error, fallback).trim().replace(/(?<![.!?…])$/, '.')
  return said.includes(after) ? said : `${said} ${after}`
}

/** Try again for the attention dialog, only where it can help: HQ's final answer (not allowed, gone, settled already) is the same the next time. */
export const tryAgain = (error: unknown, retry: () => void): { retry?: () => void } => (isFinal(error) ? {} : { retry })
