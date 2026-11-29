/**
 * A person's Private channel in a shared conversation (since 1.8): the part only they
 * and the agents answering them read, marked "Only you". What memory found for a message others read is never put in
 * the answer; hq writes it there instead, as a memory note the person answers with *Use it here* or *Not now*.
 */
import type { NoticeBody } from './conversation.js'

/** `offered` until the person answers; `used` once shared into the main conversation; `declined` after *Not now*. */
export type MemoryNoteState = 'offered' | 'used' | 'declined'

/**
 * A memory note, on a NOTICE in the person's Private channel. `text` is what *Use it here* posts, under the person's
 * name, in the main conversation; `sharedMessageId` is that message once posted.
 */
export type MemoryNote = {
  state: MemoryNoteState
  /** The remembered item's title. */
  title: string
  text: string
  sharedMessageId?: string
}

/** A NOTICE's body, when it is a memory note. A client before 1.8 shows its `text` as a quiet line. */
export type MemoryNoteBody = NoticeBody & { memoryNote?: MemoryNote }

/** The person's answer to a memory note: *Use it here* (`use`) or *Not now* (`not_now`). */
export type AnswerMemoryNoteArgs = { conversationId: string; messageId: string; answer: 'use' | 'not_now' }

/** The note as it now stands. Answering one already answered changes nothing and gives its state. */
export type AnswerMemoryNoteResult = { state: MemoryNoteState; sharedMessageId: string | null }

/**
 * Since 1.9. The line hq writes in the main conversation when an agent answered a request others can see in someone's
 * own space: its `text` names no one ("Kernel answered privately."); the screen names the person from
 * `answeredPrivatelyFor`, so no stored text outlives the person's erasure.
 */
export type PrivateAnswerLineBody = NoticeBody & { answeredPrivatelyFor?: string }

/**
 * Since 1.9. The line hq writes in the main conversation when an agent answered a request others can see in a
 * project's channel ("Kernel answered in Payments. Only people who can access Payments see it."). `answeredInProject`
 * is that project's id, given only to a viewer who can access the project now, so a screen hides the line for someone
 * who reads that place's part without reading it from the words. Anyone else gets the line's `text` alone.
 */
export type PlaceAnswerLineBody = NoticeBody & { answeredInProject?: string }
