import type { ReactNode } from 'react'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { formatTime } from '@agenthix/ui/sessions'
import type { ConversationAgentView, ConversationMessageView } from '../../shared/conversations/protocol'
import { voiceLength } from '../voiceClient/voiceUi'
import type { ReplyView } from './ReplyBody'
import { SummarisedMarker } from './SummarisedMarker'
import { NewConversationOffer } from './NewConversationOffer'
import { LivePreviewOffer, livePreviewOfferOf } from '../../workspaceView/components/LivePreviewOffer'
import { ActionLine } from './ActionLine'
import { placeSuggestionOf } from '../placesProtocol'
import { SKILL_OUTCOME_TARGET, skillCardOf } from '../../assets/proposals/types'
import { SkillCardRow } from './SkillCardRow'
import { TaskCard } from './TaskCard'
import { PersonText } from './PersonText'
import { SharedInMessage, unseenWords } from './SharedInMessage'
import { attachmentsOfBody } from '../shared/forLead'
import { TurnBlockView } from './TurnBlock'
import type { WorkContext } from './WorkContext'
import { SaveToTaskButton, type SaveToTask } from './SaveToTask'
import { PersonByline, PersonWords } from './PersonWords'
import { MessageCommentChips } from '../../comments/components/MessageCommentChips'
import { RunActLine } from './RunActLine'
import { runActOf } from './runActWords'
import { WayInNotice } from '../wayIn/WayInNotice'
import { SharedMessage } from './parts/SharedMessage'
import { partNoticeOf } from './parts/PartNotice'
import { membershipNoticeOf } from './members/MembershipNotice'

/**
 * The name over someone else's message, decided by its author against the viewer, whoever else has spoken; null only
 * for the viewer's own (and before the viewer is known, when nothing can be told).
 */
function otherAuthor(authorId: string | null, work?: WorkContext): string | null {
  if (!work?.myId || !authorId || authorId === work.myId) return null
  return work.people?.find((p) => p.id === authorId)?.name ?? 'A teammate'
}

/** A person's message. One still waiting behind a reply says so and offers Send now and Cancel. */
export function PersonBubble({ message, author, waiting, busy, onSendNow, onCancel, agentName, onSaveToTask, conversationId }: {
  message: Extract<ConversationMessageView, { kind: 'TEXT' }>
  /** The conversation's agent, named in the line under a message whose pictures its model could not see. */
  agentName?: string
  /** Another person's name; their bubble sits on the other side. Absent: the viewer's own. */
  author?: string | null
  waiting?: boolean
  busy?: boolean
  onSendNow?: () => void
  onCancel?: () => void
  /** In a task's conversation: *Save to the task*. */
  onSaveToTask?: SaveToTask
  /** Its conversation, for the comment chips of a message that carried comments. */
  conversationId?: string
}) {
  const carried = (message.body.comments?.length ?? 0) + (message.body.replyTo ? 1 : 0)
  return (
    <div className={`flex ${author ? 'justify-start' : 'justify-end'}`} data-testid={waiting ? 'waiting-message' : 'person-message'} data-person-words={waiting ? undefined : ''}>
      <div className={`flex max-w-[72%] flex-col ${author ? 'items-start' : 'items-end'}`}>
        <PersonByline author={author} at={message.createdAt} />
        {carried > 0 && conversationId && (
          <MessageCommentChips conversationId={conversationId} messageId={message.id} count={carried} replyTo={message.body.replyTo} />
        )}
        <SharedInMessage body={message.body} />
        {message.body.text.trim() !== '' && (
          <PersonWords><PersonText text={message.body.text} writtenAt={message.createdAt} /></PersonWords>
        )}
        {message.body.unseenBy && (
          <p data-testid="unseen-note" className="pt-1 text-right text-micro text-text-muted">
            {unseenWords(message.body.unseenBy, agentName ?? 'The agent', attachmentsOfBody(message.body).filter(f => f.kind === 'image').length || 1)}
          </p>
        )}
        {!waiting && onSaveToTask && message.body.text.trim() !== '' && (
          <div className="pt-1 text-text-muted"><SaveToTaskButton text={message.body.text} onSave={onSaveToTask} /></div>
        )}
        {waiting && (
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 pt-1 text-micro text-text-muted">
            <span>Waits for the reply to finish</span>
            <button type="button" disabled={busy} onClick={onSendNow} className={`rounded font-medium text-link not-disabled:hover:underline disabled:cursor-not-allowed disabled:opacity-40 max-lg:min-h-10 ${FOCUS_RING}`}>
              Send now
            </button>
            <span aria-hidden>·</span>
            <button type="button" disabled={busy} onClick={onCancel} className="font-medium text-text-secondary not-disabled:hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 max-lg:min-h-10">
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function QuietLine({ children }: { children: ReactNode }) {
  return <p className="text-center text-micro text-text-muted">{children}</p>
}

/**
 * One message of the record as the thread draws it (spec: On screen). Text is a bubble; the rest is one quiet
 * line or a card. The agent's words and the cards of its turn are a block (ThreadMessages groups them; one drawn
 * alone is a block of its own). Started work and requests for the person's okay are in the work bar, and the
 * person's answer to a request is not drawn.
 */
export function MessageItem({ message, agent, work, reply }: {
  message: ConversationMessageView
  agent: ConversationAgentView | null
  work?: WorkContext
  reply?: ReplyView
}) {
  switch (message.kind) {
    case 'TEXT':
      if (message.role === 'PERSON' && message.body.sharedFrom) return <SharedMessage message={message} from={message.body.sharedFrom} work={work} />
      if (message.role === 'PERSON') return <PersonBubble message={message} author={otherAuthor(message.authorId, work)} agentName={agent?.name} onSaveToTask={work?.saveToTask} conversationId={work?.conversationId} />
      return <TurnBlockView block={{ cards: [], words: [message], set: [] }} agent={agent} work={work} reply={reply} />
    case 'FAILED':
      return <TurnBlockView block={{ cards: [], words: [message], set: [] }} agent={agent} work={work} reply={reply} />
    case 'RESULT':
      return <TurnBlockView block={{ cards: [message], words: [], set: [] }} agent={agent} work={work} reply={reply} />
    case 'NOTICE': {
      const act = runActOf(message.body)
      if (act) return <RunActLine act={act} text={message.body.text} work={work} />
      return membershipNoticeOf(message, work) ?? partNoticeOf(message, agent) ?? <WayInNotice message={message} conversationId={work?.conversationId}><QuietLine>{message.body.text}</QuietLine></WayInNotice>
    }
    case 'SUMMARISED':
      return <SummarisedMarker message={message} conversationId={work?.conversationId} />
    case 'ACTION':
      {
        // A skill an agent proposed or drafted (skills spec part 5); its review's line is for the agent, and the card shows it.
        const skill = skillCardOf(message.body)
        if (skill) return <SkillCardRow card={skill} />
        if (message.body.target?.kind === SKILL_OUTCOME_TARGET) return null
      }
      {
        const offer = livePreviewOfferOf(message.body)
        if (offer) return <LivePreviewOffer card={offer} />
      }
      if (message.body.toolName === 'offer_new_conversation' && work?.newConversationHref) {
        return <NewConversationOffer text={message.body.text} href={work.newConversationHref} />
      }
      // A place suggestion from before places were asked for: nothing can answer it now (adr-0207), so it is not shown.
      if (placeSuggestionOf(message.body)) return null
      return <ActionLine body={message.body} placePath={work?.placePath} />
    case 'VOICE_STARTED':
      return <QuietLine>Voice · {formatTime(message.createdAt)}</QuietLine>
    case 'VOICE_ENDED': {
      const { durationSec, reason } = message.body
      return <QuietLine>Voice ended{durationSec !== undefined ? ` · ${voiceLength(durationSec * 1000)}` : ''}{reason ? ` · ${reason}` : ''}</QuietLine>
    }
    case 'TASK':
      return <TaskCard body={message.body} />
    default:
      return null
  }
}
