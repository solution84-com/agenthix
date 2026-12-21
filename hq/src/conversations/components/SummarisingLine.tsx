import { Loader2 } from 'lucide-react'

/** The line at the end of the thread while a summary asked for is being made. */
export function SummarisingLine() {
  return (
    <div role="status" data-testid="summarising" className="mx-auto flex w-full max-w-[720px] items-center gap-2 px-4 py-1 text-small text-text-secondary">
      <Loader2 size={12} aria-hidden className="shrink-0 text-text-muted motion-safe:animate-spin" />
      Summarising…
    </div>
  )
}
