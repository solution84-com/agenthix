import { getMyQuestions, useQuery } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'

export const QUESTIONS_POLL_MS = 30_000

/** The person's open questions: one read, for the counts and for every list of them. */
export function useMyQuestions() {
  const query = useQuery(getMyQuestions, undefined, { refetchInterval: QUESTIONS_POLL_MS })
  const read = useBackgroundRead(query, { what: 'Your questions', pollMs: QUESTIONS_POLL_MS })
  return { query, read }
}
