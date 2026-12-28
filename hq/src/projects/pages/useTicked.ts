import { useEffect, useMemo, useState } from 'react'
import { bulkOutcome } from './taskSelectionWords'
import { pressFailureWords } from '../../shared/failureWords'

/**
 * The lines ticked in a list, and one change made to each of them (tasks.md T4). `each` does it once per task: a failure on
 * some is said naming them, and the ticks stay on what did not change; done to all, `said` has it for a screen reader. A line that leaves the list leaves the ticks too.
 */
export function useTicked(rows: readonly { id: string; key: string }[], onFailure: (text: string) => void) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [said, setSaid] = useState('')
  const shown = useMemo(() => new Set(rows.map(r => r.id)), [rows])
  useEffect(() => {
    setSelected(prev => {
      const kept = [...prev].filter(id => shown.has(id))
      return kept.length === prev.size ? prev : new Set(kept)
    })
  }, [shown])

  const toggle = ({ id }: { id: string }) => setSelected(prev => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })

  /** `what`: what was done to them, as in "2 of 3 tasks were archived". Answers how many it was done to, and which it was not. */
  async function each(what: string, run: (id: string) => Promise<unknown>): Promise<{ done: number; failed: string[] }> {
    setSaid('')
    const ids = [...selected]
    const results = await Promise.allSettled(ids.map(run))
    const failed = ids.filter((_, i) => results[i]!.status === 'rejected')
    const firstReason = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')?.reason
    setSelected(new Set(failed))
    const keys = failed.map(id => rows.find(r => r.id === id)?.key ?? 'a task')
    const text = bulkOutcome(what, keys, ids.length, firstReason === undefined ? null : pressFailureWords(firstReason))
    if (text) onFailure(text)
    else if (ids.length > 0) setSaid(`${ids.length} task${ids.length === 1 ? ' was' : 's were'} ${what}.`)
    return { done: ids.length - failed.length, failed }
  }

  return { selected, setSelected, toggle, clear: () => setSelected(new Set()), each, said }
}

/** What setting a parent, or taking it off, says it did to them. */
export const placedWords = (parentId: string | null) => (parentId ? 'put under the parent' : 'taken off their parent')
