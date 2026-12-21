/** What one turn of the lead (turn.ts) is given, and what it gives back. */
import type {
  AppendMessage,
  MailboxSink,
  MintTurnCapability,
  ModelAdapter,
  ModelCallError,
  ResolveConversationAccess,
  ResolvedAccess,
  LedgerKeeper,
  ToolAdapter,
  UpdateMessage,
} from '../contract'
import type { OperationStateValue, ReplyStepView } from '../../shared/conversations/protocol'
import type { ClaimedTurn, TurnConversation } from './claim'
import type { ContextTurn, LeadContext } from './context'
import type { ConversationEvents } from './events'
import type { TurnEnd, TurnRecord } from './turnRecord'
import type { StepNames } from './replySteps'
import type { FoldedName } from '@agenthix/core'
import type { BackgroundSources } from './moveToBackground'
import type { TurnSpeech } from '../voice/session'
import type { HeldUpdate } from '../voice/hand'
import type { CompactAtStart } from '../long/turnStart'
import type { TurnPictures } from './turnPictures'
import type { PartFilter } from '../members/parts'

/** Why a turn's signal was aborted: Stop, a message sent with Interrupt, or the lock lost to recovery. */
/**
 * `withheld`: stopped because what it was built from may no longer be shown to who reads its part now (a person's
 * memory, when someone joins; conversations/memory/heldMemory.ts). It ends as stopped and writes nothing.
 */
export type StopReason = 'stop' | 'interrupt' | 'lost' | 'withheld'

export interface TurnDeps {
  model: ModelAdapter
  tools: ToolAdapter
  resolveAccess: ResolveConversationAccess
  fixTalkingAccess(conversationId: string, access: ResolvedAccess): Promise<boolean>
  mint: MintTurnCapability
  context(conversation: TurnConversation, agentId: string, turn: ContextTurn, foldedTools?: readonly FoldedName[], part?: PartFilter): Promise<LeadContext>
  /**
   * What an agent answering in this part of the conversation may be given, as access stands now (members/parts.ts);
   * without it, the whole conversation, as before shared conversations.
   */
  part?(conversation: TurnConversation, channelId: string | null): Promise<PartFilter>
  appendMessage: AppendMessage
  updateMessage: UpdateMessage
  /** Whether the thread already shows this operation as started. */
  hasOperationStarted(operationId: string): Promise<boolean>
  /** The operation's own line, from its row, and the conversation's outstanding count with it; null when it is gone. */
  operationLine(operationId: string): Promise<OperationLine | null>
  record: TurnRecord
  events: ConversationEvents
  mailbox: MailboxSink
  log(line: string): void
  logError(message: string, err: unknown): void
  now(): Date
  waitLimitMs: number
  /** Model calls in one turn at most: each tool round is one. Its last is words only. */
  maxSteps: number
  /** Steps that looked something up, after which hq moves the rest of the reply to the background. */
  moveAfterSteps: number
  /** What hq's own move reads; without it, a long reply ends in words. */
  background?: BackgroundSources
  /** The time now for the person, as the model is told it; without it, the model is told none. */
  clock?(personId: string | null): Promise<string | null>
  /** The person's timezone, for when a task set for a time starts; without it, such a time is told in UTC. */
  timezone?(personId: string): Promise<string | null>
  /** Names a step's line may show (a project's); without it, a step names none. */
  stepNames?: StepNames
  /** Names an untitled conversation from the person's first message and `reply`, on `access`; one titled is left. */
  titleConversation?(conversationId: string, access: ResolvedAccess, reply: string, turnId?: string): Promise<void>
  /** Voice (conversations/voice/): the turn's speech, when someone is listening to it. */
  voice?: {
    begin(claimed: ClaimedTurn): TurnSpeech | null
    /** While someone holds voice, cards awaiting a turn wait for their invitation, and the agent raises its hand. */
    holdsCards?(conversationId: string): boolean
    raiseHand?(conversationId: string, update: HeldUpdate): void
  }
  /** Compaction at the marks (long/), before the context is assembled; what the summariser used counts as the turn's. */
  compactAtStart?: CompactAtStart
  /** The ledger (long/): an operation this turn started is open in it. */
  ledger?: Pick<LedgerKeeper, 'record'>
  /** The pictures the turn gives its model beside the words (turnPictures.ts); without it, the words alone. */
  pictures?(conversation: TurnConversation, access: ResolvedAccess, inputIds: readonly string[], part?: PartFilter): TurnPictures
  /** The model a reply was written on, as its body carries it (core's `AnswerModel`); null to carry none. */
  answerModel?(conversation: TurnConversation, access: ResolvedAccess): Promise<string | null>
}

export interface RunningTurn {
  claimed: ClaimedTurn
  signal: AbortSignal
  /** Everything streamed so far, after each piece: what a screen joining now is replayed. */
  onText(text: string): void
  /** The reply's steps so far, and when it began to work: what a screen joining now is replayed. */
  onSteps?(live: { from: Date; steps: ReplyStepView[] }): void
}

/** `startsAt`: when a task set for a time starts; setting it completed the operation (walkthrough finding 33). */
export interface OperationLine { title: string; state: OperationStateValue; boundaryName?: string; startsAt?: Date; outstanding: number }

/** How the turn ended, and what it said: a turn that answers no person notifies with its first line. */
export interface TurnOutcome { state: TurnEnd; error: string | null; text: string }

export type ErrorKind = ModelCallError['kind'] | null
