/** The conversation layer's seams (../contract.ts, which exports them all): the conversation and its record. */
import type {
  ConversationHomeValue,
  ConversationMessageKindValue,
  ConversationMessageView,
  ConversationQueueStateValue,
  ConversationRoleValue,
  MessageBodyByKind,
} from '../../shared/conversations/protocol'

/** The fields of a conversation every part reads to decide who it is for. */
export interface ConversationHomeRef {
  id: string
  home: ConversationHomeValue
  projectId: string | null
  taskId: string | null
  openedById: string
  agentId: string | null
}

// ── The record (src/conversations/store/) ──

export interface AppendMessageInput<K extends ConversationMessageKindValue = ConversationMessageKindValue> {
  conversationId: string
  role: ConversationRoleValue
  kind: K
  body: MessageBodyByKind[K]
  authorId?: string | null
  agentId?: string | null
  /** A person's message: the client's id, so admitting it twice stores it once. */
  clientMessageId?: string | null
  operationId?: string | null
  turnId?: string | null
  queueState?: ConversationQueueStateValue | null
  spoken?: boolean
  /** A reply that only asks the person to go on (voice, active listening). */
  encouragement?: boolean
  /**
   * Places hq found the content came from beyond its default (adr-0206): a reply's context and what its tools read,
   * a summary's folded messages. Added to the default, never in place of it; never taken from an agent or a client.
   */
  alsoFrom?: readonly string[]
  /**
   * `alsoFrom` is everything this message's words came from: its writer is hq code that knows all of it (a turn's
   * reply, from its context and what its tools read). Outside a task's conversation, such a message of the main
   * conversation carries exactly those places and not the home by default. A writer that does not say so keeps the
   * home, whatever it adds.
   */
  onlyFrom?: boolean
  /** The channel it is written in; the main conversation when absent. Set only by hq's routing. */
  channelId?: string | null
}

/**
 * Stores one message at the conversation's next seq, its body encrypted, and moves lastMessageAt. A repeat of a
 * clientMessageId returns the message already stored, with `duplicate` true.
 */
/** `line`: the line hq wrote in the main conversation in place of this message, when it went to a channel some member cannot read (store/messages.ts). */
export type AppendMessage = (input: AppendMessageInput) => Promise<{ message: ConversationMessageView; duplicate: boolean; line?: ConversationMessageView }>
/** `shown`: the viewer's filter (members/reading.ts), given by every read made for a person; absent, every message of the conversation. */
export type ReadMessages = (
  conversationId: string, page: { beforeSeq?: number; limit: number }, shown?: import('../members/reading').ViewerFilter,
) => Promise<ConversationMessageView[]>
export type UpdateMessage = (
  messageId: string,
  patch: { queueState?: ConversationQueueStateValue | null; turnId?: string | null; interrupted?: boolean; withdrawn?: boolean },
) => Promise<ConversationMessageView>

/** The reading rule: throws HttpError 404 when the person may not read it, 409 when they may read and not speak. */
export type RequireConversationReader = (conversationId: string, userId: string) => Promise<ConversationHomeRef>
export type RequireConversationSpeaker = (conversationId: string, userId: string) => Promise<ConversationHomeRef>
