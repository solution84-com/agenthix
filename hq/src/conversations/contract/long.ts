/** The conversation layer's seams (../contract.ts, which exports them all): long conversations. */
import type { ResolvedAccess } from './model'

// ── Long conversations (phase 4: src/conversations/long/) ──

/** The model's context window in tokens, for the marks; a conservative default for a model not known. */
export type ContextWindowOf = (model: string) => number

/**
 * The ledger (long conversations spec, The ledger): what must survive any compaction, kept from events and by the
 * lead's own tool; bounded when written as the compaction block's head.
 */
export interface LedgerKeeper {
  record(conversationId: string, entry: { kind: import('../../shared/conversations/protocol').LedgerEntryKind; text: string; operationId?: string; sourceSeq?: number }): Promise<void>
  /** An operation ended: its entry trimmed to one line. */
  closeOperation(conversationId: string, operationId: string, line: string): Promise<void>
  head(conversationId: string): Promise<import('../../shared/conversations/protocol').LedgerEntry[]>
}

/**
 * Compaction in segments: only at the start of a turn, before its first model call, or on *Summarise now*. One
 * summariser call on the talking model; the segment written once; a SUMMARISED message in the record.
 */
export interface Compactor {
  /** Whether the context the last turn sent passed the high mark of the model's window. */
  due(conversationId: string, model: string): Promise<boolean>
  compact(conversationId: string, access: ResolvedAccess, reason: 'marks' | 'person'): Promise<{ segmentId: string } | null>
}
