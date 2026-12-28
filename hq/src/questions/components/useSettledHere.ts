import { useCallback, useState } from 'react'
import type { QuestionView } from '../operations'

type List = readonly QuestionView[]

/**
 * The questions a list shows: those it was given, and those that left it while the person was looking, where they
 * were. One the person settled says so with its Undo, and one closed from a chat meanwhile doesn't vanish under their
 * hands with what they were writing. Where the two disagree, the one read last is right.
 */
export function useSettledHere({ given, givenAt, order, openId }: {
  given: List | undefined
  /** When the list was read, in ms since the epoch. */
  givenAt: number
  order: (list: List) => QuestionView[]
  openId: string | null
}) {
  const [kept, setKept] = useState<ReadonlyMap<string, { q: QuestionView; at: number }>>(new Map())
  /** A question as it was at a time: an older answer that comes later, such as one kept from before, changes nothing. */
  const keepAsOf = useCallback((q: QuestionView, at: number) => setKept(was => ((was.get(q.id)?.at ?? 0) > at ? was : new Map(was).set(q.id, { q, at }))), [])
  const keep = useCallback((q: QuestionView) => keepAsOf(q, Date.now()), [keepAsOf])
  const now = new Map((given ?? []).map((q): [string, QuestionView] => [q.id, q]))
  for (const [id, { q, at }] of kept) {
    // Still waiting as it was last seen, but gone from the list: kept only while it is open, until it is read again.
    if (now.has(id) ? at > givenAt : q.state !== 'OPEN' || id === openId) now.set(id, q)
  }
  return { shown: order([...now.values()]), keep, keepAsOf }
}
