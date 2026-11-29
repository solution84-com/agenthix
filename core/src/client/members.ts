/**
 * Since 1.6. A conversation's members, as a client reads and changes them (the unit's collaboration members spec):
 * who is in it, what adding a person would mean, roles, removing and leaving. hq answers these only while shared
 * conversations are on; while they are off each is refused. Everything here is data: the screens choose the words.
 */
import type { NoticeBody } from './conversation.js'

export type ConversationMemberRole = 'ADMIN' | 'MEMBER'

export type ConversationMemberView = {
  id: string
  kind: 'person' | 'agent'
  /** The person's or the agent's id. */
  whoId: string
  name: string
  avatarUrl: string | null
  role: ConversationMemberRole
  joinedAt: string
  addedById: string | null
}

export type ConversationMembersView = {
  /** In the order they joined, which also orders the conversation's picture. */
  members: ConversationMemberView[]
  /** The viewer's own role. */
  role: ConversationMemberRole
  /** The viewer is the last person: leaving would leave nobody, so the conversation is deleted instead. */
  leavingDeletes: boolean
  /** The viewer is the last admin: the person who becomes admin when they leave. Null otherwise. */
  leavingMakesAdmin: string | null
  /** The home is the viewer's own space: the person whose space it becomes when they leave. Null otherwise. */
  leavingPassesHomeTo: string | null
}

/** What the adder is told before they confirm adding this person. */
export type AddPersonFacts = {
  /** They are in the conversation already. */
  alreadyIn: boolean
  /** They are no longer in the organisation, so they cannot be added. */
  leftOrganisation: boolean
  /**
   * What they will not see: each place the conversation has work from that they cannot access, with how many earlier
   * messages are from it. Only places the adder can access are named or counted.
   */
  wontSee: { place: string; kind: 'project' | 'person'; name: string | null; earlierMessages: number }[]
  /** The adder is the only person in it today. */
  onlyYouRead: boolean
  /** Only when `onlyYouRead`: an earlier answer used what an agent remembers about the adder. */
  answersUsedYourMemory: boolean
  /** The home is a person's own space, where work stays private to whoever asks. */
  homeIsAPersonsSpace: boolean
  /**
   * Since 1.7: the dialog offers moving the conversation to a project ("Work here stays private to whoever asks"):
   * its home is a person's space and the adder is an admin who may change it (`getHomeChoices` lists where to).
   */
  offerHomeChange?: boolean
}

/** What a change of membership did. */
export type MembershipChange = {
  conversationId: string
  /** The people whose reading of the conversation may have ended or begun: their sockets are checked again. */
  affected: string[]
  /** Who became admin because no admin was left; null when nobody did. */
  promotedPersonId: string | null
  /** Whose own space the home became; null when it stayed. */
  homePassedTo: string | null
  /** Since 1.7: the last person left with `deleteIfLast`, so the conversation was deleted. */
  deleted?: boolean
}

export type GetConversationMembersArgs = { conversationId: string }
export type GetAddPersonFactsArgs = { conversationId: string; personId: string }
/** One person or one agent, never both. */
export type AddConversationMemberArgs = { conversationId: string; personId?: string; agentId?: string }
export type SetConversationMemberRoleArgs = { conversationId: string; memberId: string; role: ConversationMemberRole }
export type RemoveConversationMemberArgs = { conversationId: string; memberId: string }
/**
 * `deleteIfLast` (since 1.7): the person confirmed that, being the last person in it, leaving deletes the conversation
 * (`ConversationMembersView.leavingDeletes`). Without it the last person's leave is refused, as before.
 */
export type LeaveConversationArgs = { conversationId: string; deleteIfLast?: boolean }

/**
 * Since 1.9. The organisation's people, for choosing someone to add to a conversation or to start one with: any member
 * of the organisation may read it. Only those still in it, each with their id, name and picture, and nothing else.
 * `search` keeps those whose name contains it, ignoring case; at most `ORG_PEOPLE_TO_CHOOSE_MAX` come back, by name,
 * and `more` says some were left out (search to find them).
 */
export type GetOrgPeopleToChooseArgs = { search?: string }
export type OrgPersonToChoose = { id: string; name: string; avatarUrl: string | null }
export type OrgPeopleToChoose = { people: OrgPersonToChoose[]; more: boolean }
export const ORG_PEOPLE_TO_CHOOSE_MAX = 200

/**
 * Since 1.9. A line hq writes in the main conversation when its people change, on a NOTICE as `membership`. It holds
 * ids only, never a person's name (erasing a person leaves none behind): a client names them from the conversation's
 * `named` people, and an erased person reads as a former member. `byUserId` is who did it; null when hq did (the
 * longest-standing person made admin because no admin was left, someone leaving the organisation, a space home
 * passing on). `personId` or `agentId` is who it happened to; `toPersonId` is whose own space a home passed to.
 * A client that does not know `membership` shows `text` as a quiet line.
 */
export type MembershipLineChange =
  | 'added' | 'removed' | 'left' | 'left_organisation' | 'made_admin' | 'made_member' | 'home_passed'

export type MembershipLine = {
  change: MembershipLineChange
  byUserId: string | null
  personId?: string
  agentId?: string
  toPersonId?: string
  /** ISO 8601. */
  at: string
}

/**
 * Since 1.9. The newcomer's line, on a NOTICE as `newcomer`, written once in a person's own Private channel when they
 * are added and earlier messages are hidden from them: "Earlier messages from Storefront aren't shown to you". It names
 * only projects whose name the newcomer may know (an open project); every other hidden place is folded into `others`,
 * with no number and no name. Places of someone's own space never count.
 */
export type NewcomerLine = {
  places: { projectId: string; name: string }[]
  /** Earlier messages from places the newcomer may not know of are hidden too. */
  others: boolean
}

/** Since 1.9. A NOTICE's body, when it is a membership line or the newcomer's line. */
export type MembershipLineBody = NoticeBody & { membership?: MembershipLine }
export type NewcomerLineBody = NoticeBody & { newcomer?: NewcomerLine }
