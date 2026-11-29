/**
 * Since 1.7. What a conversation's header shows (the unit's collaboration members spec, *The header*), and changing a
 * conversation's home (collaboration, section 3). hq answers these only while shared conversations are on; while
 * they are off each is refused. Everything here is data: the screens choose the words.
 */

/** A conversation's home as the header names it: a project, or a person's own space ("Your space" when it is the viewer's). */
export type ConversationHomeView =
  | { kind: 'project'; projectId: string; name: string }
  | { kind: 'space'; personId: string; name: string; yours: boolean }

/** A member other than the viewer, as the header's second line and the conversation's picture use them. */
export type ConversationHeaderMember = { kind: 'person' | 'agent'; id: string; name: string; avatarUrl: string | null }

export type ConversationHeaderView = {
  /** The conversation's own title: generated, or given by an admin. Null until it has one. */
  title: string | null
  home: ConversationHomeView
  /**
   * Every member but the viewer, people and agents, in the order they joined: the second line names the first three,
   * and the picture is the first (a direct chat) or the first two (a group).
   */
  others: ConversationHeaderMember[]
  /** No agent is in it: the lead never runs and no model is called. */
  peopleOnly: boolean
  role: 'ADMIN' | 'MEMBER'
  /** The viewer may change its home (an admin, of a conversation whose home can change). */
  mayChangeHome: boolean
  /**
   * What ⋯ counts, each only what the viewer may see. `artefacts` is always a number now; it was null while artefacts
   * were behind a flag, and stays nullable so a client written then reads it as before.
   */
  counts: { artefacts: number | null; photosAndFiles: number }
  /**
   * Since 1.9: *Agents answer only when mentioned*, as it is set now (off by default). Only an admin changes it
   * (`setAgentsAnswerOnlyWhenMentioned`); `role` says whether the viewer is one.
   */
  agentsAnswerOnlyWhenMentioned?: boolean
}

export type GetConversationHeaderArgs = { conversationId: string }

/** Where an admin may move a conversation: the projects they may work in (a member's role, not a viewer's), and their own space. */
export type HomeChoices = {
  current: ConversationHomeView
  /** The viewer may change it; false gives no choices. */
  mayChange: boolean
  projects: { projectId: string; name: string; key: string }[]
  /** Their own space is offered: false when it is already the home. */
  ownSpace: boolean
}

export type GetHomeChoicesArgs = { conversationId: string }

/** A project (by id) or the admin's own space. */
export type ConversationHomeTarget = { kind: 'project'; projectId: string } | { kind: 'space' }

export type ChangeConversationHomeArgs = { conversationId: string; to: ConversationHomeTarget }

/** What changing the home did. Nothing moves: past work keeps its places; where work runs by default, who pays for talk and where artefacts are listed change. */
export type HomeChange = { conversationId: string; home: ConversationHomeView; changed: boolean }
