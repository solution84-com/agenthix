import { useEffect } from 'react'
import { getQuestion, useQuery } from 'wasp/client/operations'
import type { QuestionView } from '../operations'

const POLL_MS = 30_000

/**
 * Reads the question open in a list by itself, and keeps it there: one settled elsewhere while the person writes says so
 * in its place, with what they had written, instead of leaving the list with it.
 */
export function useOpenQuestion(openId: string | null, keepAsOf: (q: QuestionView, at: number) => void) {
  const query = useQuery(getQuestion, { questionId: openId ?? '' }, { enabled: openId !== null, refetchInterval: POLL_MS })
  const { data, dataUpdatedAt } = query
  useEffect(() => { if (data) keepAsOf(data as QuestionView, dataUpdatedAt) }, [data, dataUpdatedAt, keepAsOf])
  return query
}
