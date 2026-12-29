import { Nudge } from '@agenthix/ui/attention'
import { useNow } from '../pages/useNow'

/** Under the place's header while its runs wait: a line, which stops nobody. */
export function WaitNotice({ words }: { words: (now: Date) => string }) {
  const now = useNow()
  return (
    <div className="shrink-0 border-b border-border-subtle px-4 py-2 lg:px-6">
      <Nudge place="meta">{words(now)}</Nudge>
    </div>
  )
}
