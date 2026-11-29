import { Share } from 'lucide-react'
import type { SharedFrom } from '@agenthix/core'
import { formatTime } from '@agenthix/ui/sessions'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'
import { SOMEONE, sharedFromWords, sharedText } from './partsWords'
import { useParts } from './useConversationParts'
import type { WorkContext } from '../WorkContext'
import { MarkdownMessage } from '../../../shared/components/MarkdownMessage'
import { SharedArtefactCard } from '../../../artefacts/components/SharedArtefactCard'

type Text = Extract<ConversationMessageView, { kind: 'TEXT' }>

/**
 * A message someone shared into the main conversation (spec section 5, *Share*): "Sam shared from Payments · 10:31"
 * over a bubble edged as a copy, with the words that were shared; for an artefact's share, the snapshot's card in
 * its place. Nothing else of the source is shown: hq keeps nothing else of it. It is an ordinary message of the main
 * conversation, so it stays when the sharer, or anyone, loses that place.
 */
export function SharedMessage({ message, from, work }: { message: Text; from: SharedFrom; work?: WorkContext }) {
  const parts = useParts()
  const myId = parts?.myId ?? work?.myId ?? null
  const mine = message.authorId === myId
  const author = mine ? null
    : (message.authorId && (parts?.nameOf(message.authorId) ?? work?.people?.find(p => p.id === message.authorId)?.name)) || SOMEONE
  const bubble = (
    <div className="rounded-2xl rounded-tr-sm border border-border-subtle bg-surface-2 px-4 py-2.5">
      <MarkdownMessage content={sharedText(message.body.text, from)} className="break-words text-reading text-text-primary" />
    </div>
  )
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`} data-testid="shared-message" data-person-words="">
      <div className={`flex max-w-[72%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
        <div className="mb-1 flex flex-wrap items-center gap-1.5 text-micro text-text-muted">
          <Share size={12} aria-hidden className="shrink-0" />
          <span className="font-medium">{author ?? 'You'}</span>
          <span>{sharedFromWords(from, mine)}</span>
          <span aria-hidden>·</span>
          <span>{formatTime(message.createdAt)}</span>
        </div>
        {message.body.sharedArtefact && parts
          ? <SharedArtefactCard conversationId={parts.conversationId} artefactId={message.body.sharedArtefact} fallback={bubble} />
          : bubble}
      </div>
    </div>
  )
}
