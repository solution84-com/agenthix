/**
 * A conversation's socket.io room, `conversation:<id>`: the names a client joins it and listens by, and what each
 * event carries.
 */
import type {
  ConversationMessageView, InferenceTurnStateValue, OperationStateValue, ReplyStepView,
} from './conversation.js'

export const CONVERSATION_SOCKET = {
  /** Client → server: join a conversation's room, after the reading rule. */
  subscribe: 'subscribeToConversation',
  unsubscribe: 'unsubscribeFromConversation',
  /** A message committed to the record: admitted, a reply finished, a card. */
  message: 'conversation:message',
  /** A message changed: taken from the queue, cancelled, marked interrupted. */
  messageUpdated: 'conversation:messageUpdated',
  /** Text streamed by the running turn. */
  delta: 'conversation:delta',
  /** *Summarise now*: it started, ended (its SUMMARISED message is in the record), or failed, and why. */
  summarise: 'conversation:summarise',
  /** On joining: what the running turn has streamed so far, so a reconnect loses nothing. */
  replay: 'conversation:replay',
  /** A turn's state changed. */
  turn: 'conversation:turn',
  /** The running turn's steps so far, each time one starts or ends. */
  steps: 'conversation:steps',
  /** An operation's state changed (activity indicator and sheet). */
  operation: 'conversation:operation',
  /** An operation's live helper lines changed (activity sheet). */
  operationLines: 'conversation:operationLines',
  /** One of the conversation's artefacts was shown, published again, deleted or restored (artefacts spec section 5). */
  artefact: 'conversation:artefact',
  /**
   * A comment tied to the conversation changed: one on its artefact or attachment, one sent to it, or one an agent
   * of it replied to (comments spec section 6). Ids only: a screen asks again, and hq checks access again.
   */
  comment: 'conversation:comment',
} as const

/**
 * Since 1.9. Sent to one person's own sockets, never to a conversation's room (the unit's collaboration safeguards,
 * section 5): what that person may read of these conversations may have changed, because their access to a place, a
 * project or a conversation was ended or granted. It carries the conversations' ids and nothing else: no place, no
 * name, no count. Each id is a conversation the person is in, or whose room one of their sockets was just taken out
 * of. A screen showing one of them reads its parts and its messages again at once; a read that is refused (404) means
 * the person is no longer in it, and the screen drops everything it holds of it.
 */
export const CONVERSATION_PERSON_SOCKET = {
  partsChanged: 'conversations:partsChanged',
} as const

export type ConversationPartsChangedEvent = { conversationIds: string[] }

/** What `subscribe` and `unsubscribe` send: the conversation's id, as a plain string. */
export type ConversationRoomArg = string

export type ConversationDeltaEvent = {
  conversationId: string
  turnId: string
  /** The characters already streamed before this text, so a client can drop what it has seen. */
  offset: number
  text: string
  /** Since 1.6. The channel the turn answers in; absent for the main conversation. */
  channelId?: string
}
/** The running reply's steps; `elapsedMs` is how long it has worked when sent, so a screen counts on from there. */
export type ConversationStepsEvent = {
  conversationId: string; turnId: string; elapsedMs: number; steps: ReplyStepView[]
  /** Since 1.6. The channel the turn answers in; absent for the main conversation. */
  channelId?: string
}
/** *Summarise now* runs apart from the request that asked for it (walkthrough finding 36); `reason` when it failed. */
export type ConversationSummariseEvent = { conversationId: string; state: 'started' | 'ended' | 'failed'; reason?: string }
export type ConversationReplayEvent = {
  conversationId: string
  turnId: string
  text: string
  /** Its steps so far, once it has taken one. */
  steps?: { elapsedMs: number; steps: ReplyStepView[] }
  /** Since 1.6. The channel the turn answers in; absent for the main conversation. */
  channelId?: string
}
export type ConversationMessageEvent = { conversationId: string; message: ConversationMessageView }
export type ConversationTurnEvent = {
  conversationId: string
  turnId: string
  state: InferenceTurnStateValue
  /** On FAILED, the reason; the FAILED message carries it in the record too. */
  error?: string
  /** Since 1.6. The channel the turn answers in; absent for the main conversation. */
  channelId?: string
}
export type ConversationOperationEvent = {
  conversationId: string
  operationId: string
  state: OperationStateValue
  title: string
  /**
   * The conversation's outstanding operations after this change, for the indicator: only
   * those the receiver may see.
   */
  outstanding?: number
  /** Since 1.6. The channel the operation is in; absent for the main conversation. */
  channelId?: string
}
/**
 * Ids and a time only: a screen asks hq for the artefact again, and hq checks who may read it then, so an event
 * reaching someone who may not read the artefact's part of the conversation tells them nothing of it.
 */
export type ConversationArtefactEvent = {
  conversationId: string
  artefactId: string
  change: 'shown' | 'updated' | 'deleted' | 'restored'
  at: string
}
export type ConversationCommentEvent = {
  conversationId: string
  commentId: string
  change: 'added' | 'edited' | 'deleted' | 'replied' | 'moved' | 'sent' | 'resolved'
  at: string
}
export type ConversationOperationLinesEvent = {
  conversationId: string
  operationId: string
  lines: string[]
  endedHelpers: number
}
