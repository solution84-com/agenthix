/**
 * A comment as a person reads it through hq (the unit's comments spec, sections 6 and 8): with its replies and sends
 * joined in, each already filtered for that reader. hq builds these; the screens only draw them.
 *
 * - An agent's reply whose words the reader may not read has `says: null`: "replied in a conversation", with its move.
 * - A send, or a person's reply that went to a conversation, names the conversation only to a reader of it; to anyone
 *   else `conversation` is null: "sent to a conversation".
 */
import type { CommentPart } from './commentParts.js'
import type { CommentState, CommentTarget } from './commentRecord.js'

/** A conversation as a send names it, or null for one the reader cannot read. */
export type CommentConversationRef = { id: string; title: string; channelPlace: string | null } | null

export type CommentAuthor = { kind: 'person'; id: string | null } | { kind: 'agent'; id: string | null }

export type CommentReplyView = {
  id: string
  by: CommentAuthor
  at: string
  /** Null: "replied in a conversation". */
  says: string | null
  /** For an agent's reply: where it was written, as the reader may know it. */
  writtenIn?: CommentConversationRef
  /** For a person's reply that went to a conversation; undefined when it stayed on the comment. */
  wentTo?: CommentConversationRef
  /** `removed`: the reply said its change removed the part, which was `part`; the comment has no pin since. */
  movedFrom: { part: CommentPart; fingerprint: string | null; removed?: true } | null
  /** Its author may edit or delete it: nobody has answered it yet. */
  mayChange: boolean
  editedAt: string | null
}

export type CommentSendView = {
  conversation: CommentConversationRef
  /** The message it went with, for a reader of the conversation; null otherwise. */
  messageId: string | null
  by: string | null
  at: string
  /** It went as a person's reply in the thread. */
  asReply: boolean
}

/**
 * Whether the file is as the comment was pinned: `same`; `changed` (the view looks for the part); `missing` (the file
 * is gone, a moved one included); `unknown` (the file's site did not answer, or gives no fingerprint).
 */
export type CommentFileState = 'same' | 'changed' | 'missing' | 'unknown'

/** Everyone a view names, by `commentNameKey`: their display name and picture now, from hq at this read. */
export type CommentNames = Record<string, { name: string; avatarUrl: string | null }>

/** `person:<id>` or `agent:<id>`: a name's key in `CommentNames`. */
export const commentNameKey = (by: CommentAuthor): string | null => (by.id ? `${by.kind}:${by.id}` : null)

export type CommentView = {
  id: string
  file: CommentTarget
  sourcePlace: string | null
  by: string | null
  at: string
  part: CommentPart
  /**
   * An agent's reply said its change removed the part (client protocol 1.9, optional): the comment reads *Unpinned* at
   * once and has no pin; `part` is what it pointed at. Absent while the part is there.
   */
  removed?: true
  fromPage: boolean
  fileFingerprint: string | null
  /** The file's version (size and time) when no fingerprint could be had. */
  fileVersion: string | null
  versions: [string, string] | null
  says: string
  state: CommentState
  resolved: { by: string | null; at: string } | null
  missingSince: string | null
  /** Its file now against where it was pinned: the view looks for the part only when `changed`. */
  fileState: CommentFileState
  editedAt: string | null
  /** The latest entry is an agent's reply: the comment waits for a person. */
  toReview: boolean
  /** Its author may edit or delete it: it was never sent. */
  mayChange: boolean
  /** The reader may reply, send and resolve: they see it and may post where it is. */
  mayPost: boolean
  replies: CommentReplyView[]
  sends: CommentSendView[]
  /**
   * The names of the comment's author, its resolver, every reply's author and every sender (client protocol 1.5,
   * optional): absent from an hq that does not give them, when the screen looks them up itself. Someone hq no longer
   * knows is left out, and reads "Someone".
   */
  names?: CommentNames
}

/** Who sees a file's comments, for the panel's header ("seen by everyone in Storefront"). */
export type CommentsSeenBy =
  | { kind: 'place'; place: string; name: string }
  | { kind: 'conversation'; conversationId: string; title: string; channelPlace: string | null; channelName: string | null }

/**
 * Since client protocol 1.9, `getCommentSendWhere`: where a message carrying these comments, or a reply in this
 * comment's thread, would go now (the unit's comments spec, sections 6 and 8): the main conversation; a place's
 * channel (`open` false: it is opened with the message), "goes with a message in the Payments channel"; the sender's
 * own Private channel, for a file in their own space; or refused, with why. Decided again when it is sent.
 */
export type CommentSendWhere =
  | { kind: 'main' }
  | { kind: 'place'; place: string; name: string; open: boolean }
  | { kind: 'private'; open: boolean }
  | { kind: 'refused'; why: string }

/** A comment chip in a sent message: the comment as it is now, or the message's own copy once it is gone. */
export type MessageCommentChip =
  | { id: string; state: 'live'; comment: CommentView }
  | { id: string; state: 'cleared'; why: 'resolved' | 'file'; copy: { on: string; part: CommentPart; says: string; by: string | null; byName?: string | null } }
