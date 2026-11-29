/**
 * Since 1.6. The parts of a shared conversation as one person reads them (the unit's collaboration spec, section 5):
 * the main conversation, each place's channel they can read, and their own Private channel, shown as one timeline in
 * time order. hq answers these while shared conversations are on.
 *
 * **One timeline, no counting numbers.** Since 1.6, every message view hq sends carries the time
 * it was written as its `seq` (milliseconds since 1970), never a part's own message number: a gap between two
 * numbers would count records the viewer cannot see. The timeline is ordered by that time, and the message's `id` is
 * the cursor a screen pages back from (`GetConversationMessagesArgs.before`) and marks read through
 * (`MarkConversationReadArgs.throughSeq`, given that `seq`). A message in a channel carries the channel's id
 * (`ConversationMessageView.channelId`); `getConversationParts` says what each channel is.
 */

/**
 * A part of the conversation, as the viewer may read and send to it.
 * - `main`: the main conversation, which every member reads.
 * - `place`: a place's channel; `name` is the project's name, `people` the members who read it now (the viewer among
 *   them), and `agents` the conversation's agents that read it, for the block's mark ("Payments only · you and Kernel").
 * - `private`: the viewer's own Private channel ("Only you"). `channelId` is null until it is first needed: a message
 *   sent to it opens it.
 */
export type ConversationPartView =
  | { kind: 'main' }
  | {
    kind: 'place'; channelId: string; place: string; name: string; people: string[]
    /**
     * Since 1.9. The agents that read this part: every agent of the conversation, since whichever answers in a
     * place's channel is given its records ("Payments only · you and Kernel"). Ids, named through the header.
     */
    agents?: string[]
  }
  | { kind: 'private'; channelId: string | null }

/** `parts`: main first, then the places' channels by name, then the Private channel. */
export type ConversationPartsView = {
  parts: ConversationPartView[]
  /** Whether the message box offers the *To:* choice: the viewer reads more than the main conversation. */
  choose: boolean
}

export type GetConversationPartsArgs = { conversationId: string }

/**
 * Where a person's message goes: the main conversation (as without it), a place's channel they can read, or their own
 * Private channel. Anything else is refused as not found, and nothing is sent.
 */
export type ConversationPartRef = { kind: 'main' } | { kind: 'place'; channelId: string } | { kind: 'private' }
