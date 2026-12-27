/** Whom a task waits for an answer from: the reader, and others by name. */
export type TaskWaitsFor = { you: boolean; others: string[] }

/** "Waiting for you and Sam", "Waiting for you, Sam and 2 others", "Waiting for Sam and Priya". */
export function waitsForWords({ you, others }: TaskWaitsFor): string {
  const all = [...(you ? ['you'] : []), ...others]
  const named = all.length <= 3 ? all : [...all.slice(0, 2), `${all.length - 2} others`]
  return `Waiting for ${named.length < 2 ? named.join('') : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`}`
}

/** The words beside a task's state wherever it is listed, stronger when it is the reader it waits for. None waits for nobody. */
export function WaitsForMark({ waitsFor, className = '' }: { waitsFor?: TaskWaitsFor | null; className?: string }) {
  if (!waitsFor || (!waitsFor.you && waitsFor.others.length === 0)) return null
  const words = waitsForWords(waitsFor)
  return (
    <span data-testid="waits-for" title={words} className={`min-w-0 truncate text-micro ${waitsFor.you ? 'font-medium text-text-primary' : 'text-text-secondary'} ${className}`}>
      {words}
    </span>
  )
}
