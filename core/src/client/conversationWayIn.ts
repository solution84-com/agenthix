/**
 * The way in for an agent asked for work in a project it is not in (since 1.9; the unit's collaboration spec,
 * section 3): a card hq writes from the refused admission, never from the agent's words, since one press gives the
 * agent the project. It is a NOTICE whose body carries `wayIn`, labelled with that project, so only people who can
 * access the project see it.
 *
 * - *Add to Storefront*, for someone who may add agents to the project: the agent joins it.
 * - *Ask a Storefront admin*, for the person who asked otherwise: the project's admins are notified, with no
 *   conversation content, and answer with *Add to Storefront* or *Not now*.
 * - *Bring Ledger in*, when another agent of the project could do it: that agent joins the conversation.
 *
 * Whether the viewer may add or ask is theirs alone, so it is read with `getWayInFacts`, never stored on the card.
 */
import type { NoticeBody } from './conversation.js'

/** `offered` until someone acts; `asked` while the project's admins have the request; then `added` or `declined`. */
export type WayInState = 'offered' | 'asked' | 'added' | 'declined'

export type WayIn = {
  state: WayInState
  agentId: string
  agentName: string
  projectId: string
  projectName: string
  /** The person whose request was refused: the work is theirs. */
  askerId: string
  /** Agents of the project that could do it instead, the conversation's own first. */
  bringIn: { agentId: string; name: string }[]
  /** Agents brought in from this card. */
  broughtIn?: string[]
}

/** A NOTICE's body, when it is a way in. A client before 1.9 shows its `text` as a quiet line. */
export type WayInBody = NoticeBody & { wayIn?: WayIn }

export type GetWayInFactsArgs = { conversationId: string; messageId: string }

/** What this viewer may do on the card now. `reason` says why they may do neither. */
export type WayInFacts = { mayAdd: boolean; mayAsk: boolean; mayBringIn: boolean; reason: string | null }

/** `bringInAgentId` names the agent for `bring_in`. */
export type AnswerWayInArgs = { conversationId: string; messageId: string; answer: 'add' | 'ask' | 'bring_in'; bringInAgentId?: string }

export type AnswerWayInResult = { state: WayInState }

/** A project admin's answer to the request, from its notification. */
export type AnswerAgentJoinRequestArgs = { notificationId: string; answer: 'add' | 'not_now' }
