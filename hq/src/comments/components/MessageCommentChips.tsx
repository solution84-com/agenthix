import { Check, MessageSquareText } from 'lucide-react'
import { getMessageComments, useQuery } from 'wasp/client/operations'
import type { MessageCommentChip } from '@agenthix/core'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { useFileViewer } from '../../storage/pages/viewer/useFileViewer'
import { useCommentTray } from '../commentTray'
import { FILE_GONE_WHY, PART_GONE_WHY, UNPINNED, partName, viewerTargetOfComment } from '../commentWords'

const CHIP = `inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-small max-lg:min-h-9 ${FOCUS_RING}`

/** "replied on Starter price": the comment a person's reply in its thread went with. */
const replyWords = (name: string) => `Reply on ${name}`

/**
 * The comment chips of a sent message (the unit's comments spec, section 6; the reference's 04 B and C), drawn only for
 * a message that carried comments. A live chip opens Comments mode at its comment, its part outlined; one whose
 * comment was removed reads from the message's own copy, "resolved and cleared" (or "cleared with its file"), and
 * opens nothing. What a reader may not see hq leaves out, so it is not drawn.
 */
export function MessageCommentChips({ conversationId, messageId, count, replyTo }: {
  conversationId: string
  messageId: string
  count: number
  replyTo?: string
}) {
  const { data } = useQuery(getMessageComments, { conversationId, messageId }, { enabled: count > 0 })
  const tray = useCommentTray()
  const viewer = useFileViewer()
  const chips = ((data?.chips ?? []) as MessageCommentChip[])
  if (chips.length === 0) return null

  const openChip = (chip: Extract<MessageCommentChip, { state: 'live' }>) => {
    if (tray?.openComment?.(chip.comment.id, chip.comment.file)) return
    const target = viewerTargetOfComment(chip.comment, { kind: 'conversation', conversationId }, conversationId)
    if (target) viewer.open(target)
  }

  return (
    <div className="mb-1 flex flex-wrap justify-end gap-1.5" data-testid="message-comment-chips">
      {chips.map(chip => {
        if (chip.state === 'cleared') {
          const name = partName(chip.copy.part, 32)
          const why = chip.why === 'file' ? 'cleared with its file' : 'resolved and cleared'
          return (
            <span key={chip.id} title={why} className={`${CHIP} border border-dashed border-border-strong text-text-muted`} data-testid="cleared-comment-chip">
              <Check size={14} aria-hidden /><span>{name} · {why}</span>
            </span>
          )
        }
        const name = partName(chip.comment.part, 32)
        // A file hq has learned is gone says so on the chip too, with no file opened (comments-parts section 2).
        const missing = chip.comment.state === 'open' && !!chip.comment.missingSince
        const removed = chip.comment.state === 'open' && !missing && !!chip.comment.removed
        return (
          <button key={chip.id} type="button" title="Open this comment" onClick={() => openChip(chip)}
            className={`${CHIP} bg-chip text-text-primary hover:bg-surface-hover`} data-testid="comment-chip">
            <MessageSquareText size={14} aria-hidden className="text-text-muted" />
            <span>{chip.id === replyTo ? replyWords(name) : name}{(missing || removed) && <span className="text-text-muted" title={missing ? FILE_GONE_WHY : PART_GONE_WHY}> · {UNPINNED}</span>}</span>
          </button>
        )
      })}
    </div>
  )
}
