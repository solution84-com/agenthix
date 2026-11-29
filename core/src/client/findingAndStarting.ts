/**
 * Finding conversations by where they worked, the places *Copy to…* offers, and the new-conversation box's defaults
 * (collaboration, section 3 and *Screens*). Operations of their own; each answers only for the signed-in person.
 */

/**
 * `mine` (the default): every people's conversation the person is in. `all` is for when agent conversations join the
 * list; until then it is the same as `mine`. A screen narrows to the ones the person started by `openedByMe`.
 */
export type ProjectConversationsFilter = 'mine' | 'all'

/** What a row of the project's list adds to a conversations-list row (`InboxConversation`). */
export type ProjectConversationExtra = { openedByMe: boolean }

/**
 * Every conversation the person is in that worked in the project: homed there, or holding a record they may see
 * whose source places include it. For a pinned project's list and the project's Conversations tab. Its rows are the
 * conversations list's rows (`InboxConversation`) with `ProjectConversationExtra`, newest first.
 */
export type GetProjectConversationsArgs = { projectId: string; filter?: ProjectConversationsFilter }

/** A place a file or an artefact can be copied into. */
export type CopyPlaceOffer = { ownerType: 'project' | 'user'; ownerId: string; name: string }

/**
 * Where *Copy to…* may copy, for this person in this conversation: the places the conversation worked in that they
 * may work in (Member or Admin, never Viewer), the home first, then their own space, last. An item's own rule (R3)
 * narrows this further; the copy itself is checked again.
 */
export type GetCopyPlacesArgs = { conversationId: string }
export type CopyPlacesResult = { places: CopyPlaceOffer[] }

/** Where the new-conversation box opens: started inside a project, or not. */
export type GetStartDefaultsArgs = { projectId?: string }

/**
 * The new-conversation box's defaults: *With* filled in with an agent (from inside a project, its agent; otherwise
 * the one the person talked to last), and *Where*, shown only once an agent is in *With*. `from` names the project
 * the conversation will be homed in ("From Storefront"); null for the person's own space.
 */
export type StartDefaults = {
  agentId: string | null
  from: { projectId: string; name: string } | null
  where: { kind: 'space' } | { kind: 'project'; projectId: string; name: string }
}
