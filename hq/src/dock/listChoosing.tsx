import { useCallback, useEffect, useState } from 'react'
import { useAction, archiveConversation, markConversationRead, reopenConversation } from 'wasp/client/operations'
import { Button, FOCUS_RING } from '@agenthix/ui/primitives'
import { ShowAttention } from '@agenthix/ui/attention'
import { actionErrorText } from '../conversations/hooks/threadState'
import type { InboxConversation } from '../shared/conversations/inbox'

/** How long "2 archived · Undo" stays under the bar. */
export const UNDO_MS = 6000

type Act = (c: InboxConversation) => Promise<unknown>

/**
 * Doing one thing to several conversations (Select, Mark all as read), as the Chat page did: each is asked on its own;
 * when some fail, one line says how many and why, the others having been done, and the failed ones stay ticked so
 * they can be tried again.
 */
export function useForEach() {
  const [problem, setProblem] = useState<string | null>(null)
  const run = useCallback(async (picked: InboxConversation[], act: Act): Promise<{ done: InboxConversation[]; failed: InboxConversation[] }> => {
    setProblem(null)
    const results = await Promise.allSettled(picked.map(act))
    const failed = picked.filter((_, i) => results[i].status === 'rejected')
    const first = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
    if (first) setProblem(`${failed.length} of ${picked.length} could not be changed: ${actionErrorText(first.reason)} The others were.`)
    return { done: picked.filter((_, i) => results[i].status === 'fulfilled'), failed }
  }, [])
  const problemLine = <ShowAttention kind="alert" text={problem} title="That did not work" onClose={() => setProblem(null)} />
  return { run, problemLine }
}

/** The operations the list acts with: those the Chat page used, with Unarchive the archive's own Reopen. */
export function useListActions() {
  const archive = useAction(archiveConversation)
  return {
    markRead: (c: InboxConversation) => markConversationRead({ conversationId: c.id, throughSeq: c.lastSeq }),
    archive: (c: InboxConversation) => archive({ conversationId: c.id }),
    unarchive: (c: InboxConversation) => reopenConversation({ conversationId: c.id }),
  }
}

/** The ticked rows while selecting; a press on a row ticks it. */
export function useChoosing() {
  const [choosing, setChoosing] = useState(false)
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string) => setChosen((was) => {
    const next = new Set(was)
    if (!next.delete(id)) next.add(id)
    return next
  })
  const stop = () => { setChoosing(false); setChosen(new Set()) }
  return { choosing, chosen, start: () => setChoosing(true), stop, toggle, keep: (ids: string[]) => setChosen(new Set(ids)) }
}

/**
 * The select bar (g2-archive-3, page 2), in the list's bar's place: how many are ticked, then Mark read and Archive (in
 * Archived, Unarchive), and Cancel; Esc in the list leaves select too.
 */
export function ChoosingBar({ count, archived, onMarkRead, onArchive, onUnarchive, onCancel }: {
  count: number
  archived: boolean
  onMarkRead: () => void
  onArchive: () => void
  onUnarchive: () => void
  onCancel: () => void
}) {
  return (
    <div data-testid="choosing-bar" className="flex min-w-0 flex-1 items-center gap-2 text-small text-text-muted">
      <span className="min-w-0 flex-1 truncate">{count} selected</span>
      {archived
        ? <Button type="button" size="sm" variant="secondary" disabled={count === 0} onClick={onUnarchive}>Unarchive</Button>
        : (
          <>
            <Button type="button" size="sm" variant="secondary" disabled={count === 0} onClick={onMarkRead}>Mark read</Button>
            <Button type="button" size="sm" variant="secondary" disabled={count === 0} onClick={onArchive}>Archive</Button>
          </>
        )}
      <Button type="button" size="sm" variant="secondary" onClick={onCancel}>Cancel</Button>
    </div>
  )
}

/** "2 archived · Undo", under the bar for a few seconds after archiving from Select. */
export function UndoLine({ count, onUndo, onGone }: { count: number; onUndo: () => void; onGone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onGone, UNDO_MS)
    return () => clearTimeout(t)
  }, [onGone])
  return (
    <p role="status" data-testid="undo-line" className="shrink-0 border-b border-border-subtle px-4 py-1.5 text-small text-text-secondary">
      {count} archived ·{' '}
      <button type="button" onClick={onUndo} className={`rounded font-medium text-link hover:underline ${FOCUS_RING}`}>Undo</button>
    </p>
  )
}
