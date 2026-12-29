/** The conversation layer's seams (../contract.ts, which exports them all): the turn's authority and its tools. */
import type { CapabilityEffectivePermissions, FoldedName, KnowledgeStepView } from '@agenthix/core'
import type { OrgRole } from '../../server/identity/rolePolicy'
import type { ConversationHomeValue } from '../../shared/conversations/protocol'
import type { ConversationHomeRef } from './record'
import type { LeadToolCall, LeadToolDefinition } from './model'

// ── The turn's authority and its tools (src/conversations/tools/) ──

/**
 * The authority one turn acts with (adr-0082): minted per turn for the author it answers — that person's
 * membership and tool permissions — or, for a report turn (actingUserId null), the home's reading authority.
 * Never stored; dies with the turn.
 */
export interface TurnCapability {
  conversationId: string
  turnId: string
  agentId: string
  /**
   * The place the turn acts in, as a conversation's home reads: the conversation's own home, or `PERSON` (with no
   * project) where its asker cannot act in the home and acts in their own space instead (tools/turnPlace.ts). Every
   * check of a turn's place reads it; it is not always the conversation's own home.
   */
  home: ConversationHomeValue
  projectId: string | null
  taskId: string | null
  actingUserId: string | null
  /**
   * For a turn that answers no one: the person whose reading authority it reads with — the one who opened a
   * personal or project conversation, who alone may read it. Null in a task's thread, which has no one reader.
   */
  readerUserId?: string | null
  /** The part the turn answers in (adr-0206): a channel, or the main conversation when null or absent. Set by hq from the messages it answers. */
  channelId?: string | null
  /** What the turn answers: a report turn is offered no tools; a continuation acts as the person who authorised it. */
  trigger?: 'MESSAGE' | 'REPORT' | 'CONTINUATION'
  /** For a continuation turn: how deep its sequence already is (the obligation it carries out). */
  continuationDepth?: number
  role: OrgRole | null
  permissions: CapabilityEffectivePermissions
  expiresAt: number
}

export type MintTurnCapability = (input: {
  conversation: ConversationHomeRef
  turnId: string
  agentId: string
  actingUserId: string | null
  /** What the turn answers; MESSAGE when absent. */
  trigger?: TurnCapability['trigger']
  /** For a continuation turn: the depth of the obligation it carries out. */
  continuationDepth?: number
  /** For a report: the person whose work it reports, whom it reads as (coordinator/claim.ts). */
  reportForUserId?: string
}) => Promise<TurnCapability>

/**
 * What a tool call gave the lead. `done` results are already capped (RESULT_CAP_CHARS). `knowledge`: what a knowledge
 * call did, which its work step keeps for the screen; never shown to the model.
 */
export type ToolCallOutcome =
  | {
    status: 'done'; operationId: string; result: unknown; knowledge?: KnowledgeStepView
    /** The places what the call gave came from, found by hq (adr-0206): the reply that reads it carries them. */
    sourcePlaces?: readonly string[]
  }
  | { status: 'accepted'; operationId: string }
  | { status: 'waitingApproval'; operationId: string }
  | { status: 'refused'; reason: string }

/** Where a detached call's end is reported, so the coordinator can take it in after the turn. */
export interface MailboxSink {
  operationSettled(conversationId: string, operationId: string): void
}

export interface ToolAdapter {
  /** The tools the lead may call in this turn, under its capability. */
  toolsFor(capability: TurnCapability): Promise<LeadToolDefinition[]>
  /** The tools the turn finds by search rather than is shown, by name and area, for the area lines; none when absent. */
  foldedFor?(capability: TurnCapability): Promise<FoldedName[]>
  /**
   * Runs one call: creates its Operation row first, waits up to `waitLimitMs` for a foreground tool, and past
   * that detaches the same call, which carries on and reports to `mailbox` when it ends.
   */
  call(
    capability: TurnCapability,
    call: LeadToolCall,
    options: {
      waitLimitMs: number; signal: AbortSignal; mailbox: MailboxSink
      /** The tools the part the turn answers in is not offered (coordinator/partTools.ts): the tool search finds and runs none of them. */
      notOffered?: (name: string) => boolean
      /** Of its background work's tools, those the search does not name to a turn in this part. */
      notNamed?: (name: string) => boolean
    },
  ): Promise<ToolCallOutcome>
  /**
   * Whether this call only reads and runs as asked, without a person's approval: such calls in one step run side by
   * side. Anything else, or every call when absent, runs on its own.
   */
  readsOnly?(capability: TurnCapability, call: LeadToolCall): boolean
}
