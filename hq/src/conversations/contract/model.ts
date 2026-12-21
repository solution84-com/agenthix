/** The conversation layer's seams (../contract.ts, which exports them all): the model a conversation talks on, and the model. */
import type { z } from 'zod'
import type { ToolArea } from '@agenthix/core'
import type { CallCosting } from '../../billing/types'
import type { ConversationHomeRef } from './record'

export type ModelProvider = 'anthropic' | 'openai' | 'google' | 'openrouter' | 'openai_compatible' | 'inworld'

// ── The model a conversation talks on (src/conversations/access/, on src/routing/) ──

/** A resolved model via a provider, with the key hq's own call presents (routing/reaching.ts). */
export interface ResolvedAccess {
  providerId: string
  /** The provider as it is named now. */
  providerName: string
  /** The provider's vendor, which picks the SDK. */
  provider: ModelProvider
  /** The model as the vendor names it. */
  model: string
  apiKey: string
  /** For an openai_compatible provider. */
  baseUrl?: string
  /** Who each call's cost belongs to and on what basis, from the resolution: the ledger's row (billing/). */
  costing?: CallCosting
}

/** What a conversation stopped on is offered instead: one model via a provider, with its one-line label. */
export interface ModelOffer { providerId: string; model: string; label: string }

/**
 * The model a conversation's turn talks on (models from one place, part 4), resolved for the person acting: the
 * model fixed to it, or with none yet, the agent's default, else the organisation's. A fixed model that cannot be
 * used now is never switched silently: `access` is null, `problem` says why, and `offer` is the one switch the
 * person may take (talkingModel.ts). `notice` is the line to record once, when the first turn fixes a model other
 * than the default it would have had.
 */
export type ResolveConversationAccess = (
  conversation: ConversationHomeRef,
  actingUserId: string | null,
) => Promise<{ access: ResolvedAccess | null; problem: string | null; offer: ModelOffer | null; notice?: string }>

// ── The model (src/conversations/model/) ──

export interface LeadToolCall { id: string; name: string; input: unknown }

/** A photo or file a person's message carries, as the lead's context names it: its message, its attachment and name. */
export interface LeadShared { messageId: string; name: string; kind: 'image' | 'file'; attachmentId?: string }
/** A picture given to the model beside the words, read from hq's conversation store for this turn. */
export interface LeadImage { mediaType: string; data: Uint8Array }

export type LeadMessage =
  | { role: 'user'; content: string; shared?: LeadShared[]; images?: LeadImage[] }
  | { role: 'assistant'; content: string; toolCalls?: LeadToolCall[] }
  | { role: 'tool'; toolCallId: string; toolName: string; result: unknown }

/** One piece of the system prompt; `cacheAfter` puts a cache breakpoint after it, where the provider has them. */
export interface PromptPart { text: string; cacheAfter?: boolean }

export interface LeadToolDefinition { name: string; description: string; input: z.ZodType }

/** A tool a turn may use, with its area: what the tool search and the area lines read (tools/foldedTools.ts). */
export interface OfferedTool extends LeadToolDefinition { area: ToolArea }

export interface LeadRequest {
  access: ResolvedAccess
  system: PromptPart[]
  messages: LeadMessage[]
  /** Index into `messages` after which a cache breakpoint goes; none when absent. */
  cacheAfterMessage?: number
  tools: LeadToolDefinition[]
  /**
   * Which tools the step may call: any (absent), or none — words only. The tools are still sent, since a provider
   * refuses tool calls in the messages without them.
   */
  toolChoice?: 'none'
  /** One per conversation, for providers that route caching by a key. */
  cacheKey: string
  maxOutputTokens?: number
  /** The reply is spoken aloud as it is written: the model reasons as little as it can, to answer sooner. */
  spoken?: boolean
  /**
   * The first step of the reply to a spoken message (the voice turn block): reasoning off, or at its lowest where the
   * provider cannot turn it off, beyond what `spoken` asks (model/anthropicThinking.ts).
   */
  firstSpokenStep?: boolean
  signal: AbortSignal
}

export interface TurnUsage { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }

export type LeadStreamEvent =
  | { type: 'text'; text: string }
  | { type: 'tool-call'; call: LeadToolCall }
  | { type: 'finish'; reason: 'stop' | 'tool-calls' | 'length' | 'other'; usage: TurnUsage }

export type ModelErrorKind = 'auth' | 'rate-limit' | 'quota' | 'unavailable' | 'invalid' | 'request' | 'cancelled' | 'other'

/** A failed model call, with the reason a person reads on the failed turn's card. */
export class ModelCallError extends Error {
  constructor(readonly kind: ModelErrorKind, readonly reasonForPerson: string, options?: { cause?: unknown }) {
    super(reasonForPerson, options)
    this.name = 'ModelCallError'
  }
}

export interface ModelAdapter {
  /** One model step, streamed. A tool call ends the step; the coordinator runs it and calls again. Throws ModelCallError. */
  stream(request: LeadRequest): AsyncIterable<LeadStreamEvent>
  /** One step, whole: the summariser's call. */
  complete(request: Omit<LeadRequest, 'tools'>): Promise<{ text: string; usage: TurnUsage }>
}
