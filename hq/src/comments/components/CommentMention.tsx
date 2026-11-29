import { AtSign } from 'lucide-react'
import { COMMENT_CAPS, type CommentView } from '@agenthix/core'
import { BUTTON_SECONDARY, Tooltip, useRefusal } from '@agenthix/ui/primitives'
import { SMALL_BUTTON } from './commentBits'

/**
 * What Mention needs (the unit's comments spec, section 6): which comments are in the message box now, whether it is
 * full, and the press that puts one there. The box is out of sight while Comments is open, so the comment says
 * *Mentioned* while its chip is in it.
 */
export type CommentMention = {
  has: (id: string) => boolean
  full: boolean
  onMention: (comment: CommentView) => void
}

const FULL = `A message carries at most ${COMMENT_CAPS.perMessage} comments. Send the ones in the box first.`

/** "@ Mention", or "Mentioned" while the comment's chip is in the message box. Nothing for someone who may not post. */
export function MentionButton({ comment, mention, phone }: { comment: CommentView; mention?: CommentMention; phone: boolean }) {
  const refusal = useRefusal(mention?.full ? { reason: FULL } : undefined)
  if (!mention || !comment.mayPost || comment.state !== 'open') return null
  if (mention.has(comment.id)) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-2 py-px text-micro text-text-secondary"
        title="In the message box now: it goes with your next message" data-testid="comment-mentioned">
        <AtSign size={12} aria-hidden />Mentioned<span className="sr-only">: in the message box, it goes with your next message</span>
      </span>
    )
  }
  const button = (
    <button type="button" title="Put this comment in the message box" onClick={() => mention.onMention(comment)}
      {...refusal.props}
      className={`${SMALL_BUTTON(phone)} ${BUTTON_SECONDARY}`}>
      <AtSign size={12} aria-hidden />Mention
    </button>
  )
  // The refusal's dialog is drawn at the body but is the card's child in React: its presses must not open the thread.
  return (
    <span className="contents" onClick={e => e.stopPropagation()}>
      {refusal.tooltip ? <Tooltip label={refusal.tooltip} side="top" wrap>{button}</Tooltip> : button}
      {refusal.dialog}
    </span>
  )
}
