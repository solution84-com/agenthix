/** The conversation layer's seams (../contract.ts, which exports them all): work and results. */
import type { z } from 'zod'
import type { ToolArea } from '@agenthix/core'
import type { OperationResult } from '../../shared/conversations/protocol'
import type { MailboxSink, ToolCallOutcome, TurnCapability } from './tools'

// ── Work and results (phase 2: src/conversations/work/) ──

/** A boundary the person and the agent share: the person's own space, or a project both belong to. */
export interface SharedBoundary {
  /** What the lead passes as `boundary`: "personal", or the project's key. */
  key: string
  type: 'user' | 'project'
  id: string
  /** "your space", or the project's name. */
  name: string
}

/**
 * The three admission checks, as they stand now (conversation layer spec, Commissioning outside the place): the
 * person is a member of the boundary; the agent is assigned there; the tool is allowed there for them. `reason`
 * is the lead's words to say ("you're not a member of Finance").
 */
export type AdmitToBoundary = (input: {
  personId: string
  agentId: string
  boundary: SharedBoundary
  /** The tool or tool group being admitted: 'start_work' for a brief, the tool's name for a task tool. */
  tool: string
  /**
   * Set when new work is started from a conversation: the boundary must be one of its places (adr-0152). Left out
   * when re-checking work already started there, which carries on after its place is removed.
   */
  conversationId?: string
}) => Promise<{ ok: true } | { ok: false; reason: string }>

/** How an operation ended. A conditional update from any outstanding state: a repeat is a no-op. */
export interface OperationEnd {
  state: 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'DETACHED'
  result?: OperationResult
  /** For FAILED: why, in words a person can act on. For CANCELLED: what its run was paused for, when that ended it. */
  error?: string
  /** No report turn for it: the person stopped it. */
  noReport?: boolean
}

/** Ends an operation once and tells the mailbox. Returns false when it had already ended (a duplicate event). */
export type SettleOperation = (operationId: string, end: OperationEnd) => Promise<boolean>

/**
 * Where the work's events land (conversation layer spec, A completion while a reply streams). Each writes the
 * card into the record, wakes an archived conversation, and schedules the conversation, whose next turn after
 * any waiting messages is one report (or continuation) turn over every card awaiting it. Each is idempotent.
 */
export interface Mailbox extends MailboxSink {
  /** The operation ended (settleOperation calls this): a RESULT card, a report turn unless noReport or closed, a notification. */
  operationEnded(operationId: string): Promise<void>
  /** A worker's run, or a task run commissioned here, asks for approval: an APPROVAL_REQUEST card awaiting a turn. */
  approvalRequested(operationId: string, request: { runId: string; reason: string; what: string }): Promise<void>
}

/**
 * The service that owns one kind of operation (WORKER: work/workers, TASK: work/tasks, TOOL: work/toolCalls).
 * Stop and the approval answer go through it, after the caller has checked the person may.
 */
export interface OperationOwner {
  /** Stops it at its owner: a worker's run is stopped, a task operation detached, a call's result abandoned. */
  cancel(operationId: string, byUserId: string): Promise<void>
  /** Carries out an answer already admitted: on approve the work goes on; on decline it is told, or cancelled. */
  answerApproval(operationId: string, answer: 'approve' | 'decline', note: string | null, byUserId: string): Promise<void>
}

/**
 * A tool only a conversation's lead has (start_work, answer_approval, cancel_operation), or a turn's own version of
 * a control-plane tool that becomes operation-returning in a conversation (run_task, create_task). Looked up
 * before the control plane's tools, by name. It creates and settles its own Operation rows.
 */
/** What part of the work a tool belongs to (core's `ToolArea`): never sent to the model. */
export type { ToolArea }

export interface ConversationTool {
  name: string
  /** Every tool the registry offers has one (work/registry.ts); optional only for the live preview's, given its area there. */
  area?: ToolArea
  /** The tool's description for this turn: start_work lists the boundaries the person and the agent share. */
  describe(capability: TurnCapability): Promise<string>
  input: z.ZodType
  /** Whether this turn may be offered it at all (the group it belongs to, the turn's trigger). */
  offered(capability: TurnCapability): Promise<boolean>
  run(capability: TurnCapability, input: unknown, options: { signal: AbortSignal }): Promise<ToolCallOutcome>
}
