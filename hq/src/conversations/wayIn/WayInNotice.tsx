import type { ReactNode } from 'react'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { WayInCard } from './WayInCard'
import { wayInOf } from './wayInCardState'

/** A NOTICE that is a way-in card is drawn as the card; any other stays its quiet line (`children`). */
export function WayInNotice({ message, conversationId, children }: { message: ConversationMessageView; conversationId?: string; children: ReactNode }) {
  if (message.kind !== 'NOTICE' || !conversationId) return <>{children}</>
  const wayIn = wayInOf(message.body)
  if (!wayIn) return <>{children}</>
  return <WayInCard conversationId={conversationId} messageId={message.id} text={message.body.text} wayIn={wayIn} />
}
