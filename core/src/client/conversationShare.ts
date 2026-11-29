/**
 * Share (since 1.9): a member copies a message of a place's channel, or of their own Private channel, into the main
 * conversation, after a preview, under their own name (the unit's collaboration spec, section 5). It is the only way
 * content crosses from a channel to the main conversation; agents have no way to do it.
 *
 * The shared message is the sharer's own message of the main conversation, with no source place. It carries the words
 * the sharer chose (the message's, or their edit of them) and a label naming where it came from, and nothing else of
 * the source: no link back, no pictures or files, no number or time of it.
 */

/**
 * Where a shared message came from: a project's channel, by name; the sharer's own Private channel; or what an agent
 * remembers about the sharer (a memory note's *Use it here*). Never a person's name: the sharer is the message's author.
 */
export type SharedFrom = { kind: 'project'; name: string } | { kind: 'own_space' } | { kind: 'memory' }

/**
 * A person's TEXT message's body, when it is a share: "Sam shared from Payments · …". `sharedArtefact` (since 1.9) is
 * the snapshot an artefact's share made, an artefact of the main conversation; its `text` is the artefact's title.
 */
export type SharedBody = { sharedFrom?: SharedFrom; sharedArtefact?: string }

export type GetSharePreviewArgs = { conversationId: string; messageId: string }

/**
 * What the preview dialog says before anything is shared: the words that will be posted, where they come from, the
 * members who cannot access where they came from (by name), and how many pictures and files stay behind. `previewKey`
 * goes back with the share: when who is in the conversation, or what they can access, changed since, the share is
 * refused and the preview is shown again.
 */
export type SharePreview = {
  text: string
  from: SharedFrom
  /** People in the conversation, other than the sharer, who cannot access where it came from. */
  cannotAccess: { personId: string; name: string }[]
  /** Pictures and files the message carried, which are not shared. */
  filesLeftOut: number
  previewKey: string
}

/** `text`: the sharer's edit (*Edit first*); the message's own words when absent. */
export type ShareConversationMessageArgs = {
  conversationId: string
  messageId: string
  previewKey: string
  clientMessageId: string
  text?: string
}

/** The shared message, as a sent one is given: its id and its number in the timeline (its time). */
export type ShareConversationMessageResult = { messageId: string; seq: number; duplicate: boolean }

/**
 * Sharing an artefact (since 1.9; the unit's artefacts spec, section 9): every file of an artefact of a place's channel,
 * or of the sharer's own Private channel, is copied into a snapshot owned by the main conversation, with no source
 * place, posted as the sharer's message labelled with where it came from. The snapshot does not follow later changes,
 * and carries no link back to the artefact it was made from.
 */
export type GetArtefactSharePreviewArgs = { conversationId: string; artefactId: string }

/**
 * What the preview says before an artefact is shared: its title, kind and when it was last published, where it comes
 * from, **every file** it copies (path and size, in order), the files a page artefact's own files never name (so the
 * page does not show them, yet they are shared too), and the members who cannot access where it came from.
 * `previewKey` goes back with the share: when the artefact was published again, or who can see it changed, the share
 * is refused and the preview is shown again.
 */
export type ArtefactSharePreview = {
  title: string
  kind: string
  updatedAt: string | null
  madeByAgentId: string | null
  from: SharedFrom
  files: { path: string; size: number }[]
  /** Files the page does not show (no other file of it names them); shared all the same. */
  notShown: string[]
  cannotAccess: { personId: string; name: string }[]
  previewKey: string
}

export type ShareConversationArtefactArgs = {
  conversationId: string
  artefactId: string
  previewKey: string
  clientMessageId: string
}

/** The shared message, as a sent one is given, and the snapshot it carries. */
export type ShareConversationArtefactResult = { messageId: string; seq: number; duplicate: boolean; artefactId: string }
