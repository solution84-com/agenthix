import { Fragment, type ReactNode } from 'react'
import { Lock } from 'lucide-react'
import type { ThreadItem } from '../../hooks/threadBlocks'
import { PartBlock } from './PartBlock'
import { agentsIn, itemKey, segmentsOf } from './partSegments'
import { lostLine } from './partsWords'
import { useParts } from './useConversationParts'

/** A quiet line of the thread about its parts, with the lock: in place of an answer, or where lost blocks were. */
export function PartLine({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p data-testid={testId} className="flex items-start gap-1.5 text-small text-text-muted">
      <Lock size={13} aria-hidden className="mt-[3px] shrink-0" />
      <span>{children}</span>
    </p>
  )
}

/**
 * The thread's items as one timeline: each run of items from one part a block of its own, the main conversation's
 * items as before, and the line where a place the viewer lost was. Outside a shared conversation's parts (no parts
 * read), every item is drawn as before.
 */
export function ThreadInParts({ items, render }: { items: ThreadItem[]; render: (item: ThreadItem) => ReactNode }) {
  const parts = useParts()
  return <>
    {segmentsOf(items, parts?.lost).map((s) => s.kind === 'item'
      ? <Fragment key={s.key}>{render(s.item)}</Fragment>
      : s.kind === 'lost'
      ? <PartLine key={s.key} testId="lost-place">{lostLine(s.name)}</PartLine>
      : (
        <PartBlock key={s.key} channelId={s.channelId} agentIds={agentsIn(s.items)}>
          {s.items.map((item) => <Fragment key={itemKey(item)}>{render(item)}</Fragment>)}
        </PartBlock>
      ))}
  </>
}

/** The reply being written, in the block of the part it answers in; as before for the main conversation. */
export function InStreamPart({ channelId, children }: { channelId?: string; children: ReactNode }) {
  return channelId ? <PartBlock channelId={channelId} agentIds={[]}>{children}</PartBlock> : <>{children}</>
}
