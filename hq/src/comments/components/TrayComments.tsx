import { Info, MessageSquareText, Send, X } from 'lucide-react'
import { getCommentSendWhere, useQuery } from 'wasp/client/operations'
import type { CommentSendWhere } from '@agenthix/core'
import { BUTTON_GHOST, FOCUS_RING } from '@agenthix/ui/primitives'
import type { CommentTray } from '../commentTray'
import { sendWhereWords } from '../commentWords'

/**
 * The comments in the message box's tray (the reference's 04 A): "1 · Starter price" as a removable chip for each
 * comment Send to chat put there. They go with the next message; nothing reaches the agent until Send. In a
 * conversation, the line under them says where the message will go when that is not everyone (comments spec section
 * 6: "Goes with a message in the Payments channel"), or why it cannot go here; hq decides again on Send.
 */
export function TrayComments({ tray, conversationId }: { tray: CommentTray; conversationId?: string }) {
  const ids = tray.comments.map(c => c.id)
  const { data } = useQuery(getCommentSendWhere, { conversationId: conversationId ?? '', comments: ids }, { enabled: !!conversationId && ids.length > 0 })
  if (tray.comments.length === 0) return null
  const { goes, refused } = sendWhereWords(data as CommentSendWhere | undefined)
  return (
    <div className="px-2 pb-1 pt-2">
      <ul aria-label="Comments going with the message" className="flex flex-wrap gap-1.5" data-testid="tray-comments">
        {tray.comments.map(c => (
          <li key={c.id} className="inline-flex max-w-full items-center gap-1 rounded-md bg-chip pl-1.5 pr-0.5 text-small text-text-primary">
            <MessageSquareText size={14} aria-hidden className="shrink-0 text-text-muted" />
            <span className="truncate">{c.n} · {c.name}</span>
            <button type="button" aria-label={`Remove comment ${c.n}`} title="Remove" onClick={() => tray.remove(c.id)}
              className={`flex size-6 shrink-0 items-center justify-center rounded max-lg:size-9 ${BUTTON_GHOST} ${FOCUS_RING}`}>
              <X size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {(goes || refused) && (
        <p data-testid="tray-comments-where" className="flex items-start gap-1 pt-1 text-micro text-text-muted">
          {goes ? <Send size={12} aria-hidden className="mt-px shrink-0" /> : <Info size={12} aria-hidden className="mt-px shrink-0" />}
          <span>{goes ?? refused}</span>
        </p>
      )}
    </div>
  )
}
