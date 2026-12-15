/** The marks every list, card and page of the plan shares: how much is done, and at risk with its why. A type is `TaskTypePill`. */
import { StatePill } from '@agenthix/ui/primitives'

interface Count { done: number; total: number }

export function ProgressBar({ done, total, thick = false }: Count & { thick?: boolean }) {
  return (
    <span className={`block overflow-hidden rounded-full bg-chip ${thick ? 'h-1.5' : 'h-1'}`}>
      <span className="block h-full rounded-full bg-success" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
    </span>
  )
}

/** The count over its bar. `part`: whose part it counts, where it isn't everything ("your part"). */
export function CountBar({ part, ...count }: Count & { part?: string }) {
  const words = `${count.done} of ${count.total}`
  return (
    <span role="img" aria-label={`${words} done${part ? `, ${part}` : ''}`} className="block">
      <span className="mb-1 block text-micro tabular-nums text-text-secondary">{words}{part && ` · ${part}`}</span>
      <ProgressBar {...count} />
    </span>
  )
}

/** `why` is the server's own words: which task, how late, and for what. */
export function RiskPill({ why }: { why: string }) {
  return <span title={why} className="inline-flex shrink-0"><StatePill tone="warning">At risk</StatePill></span>
}

export function outOfSightWords(count: number): string {
  return `${count} in ${count === 1 ? 'a project' : 'projects'} you can't see`
}
