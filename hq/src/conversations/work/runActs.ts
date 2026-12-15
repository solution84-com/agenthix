/**
 * Acting on someone else's run (collaboration, someone else's run; security rule 11).
 *
 * - **Who may.** A task's run: anyone who may start runs in its project (ADR-0095); the act's own path checks that,
 *   as the person acting, at the act (`stopTask`, `approveRequest`, `rejectRequest`). A conversation's worker runs as
 *   its person and is never steered or answered by anyone else; it may be stopped by a member who can read the
 *   channel it works in and may work in its project (never a Viewer). Anything else is the person's own.
 * - **The record.** Every stop, steer, approval and denial of a task's run is written into the task's conversation, when it
 *   has one, as a NOTICE recording who did it (`runAct.byUserId`; its text holds no name), whichever screen it was
 *   done from. An answer
 *   given on the conversation's own card is already its person's message there, so it is not written twice.
 *
 * A record that cannot be written is logged, never thrown: the act has happened.
 */
import { HttpError, prisma } from 'wasp/server'
import { approvalItems, approvalRequestPhrase, type RunActKind } from '@agenthix/core'
import { appendMessage } from '../store/messages'
import { conversationEvents } from '../coordinator/events'
import { maySeeRecord, WORK_IS_SOMEONE_ELSES } from '../members/reading'
import { Logger } from '../../server/utils/logger'
import { mayWorkInProject } from '../../projects/membership'
import { personalSessionOwner } from '../../sessions/sessionEntitlement'

const logger = new Logger('ConversationRunActs')

export const WORK_NOT_HERE = 'That work is not in this conversation'

/**
 * The words of the line, without the person's name: a stored body never holds a name, so erasing a person leaves none
 * behind (adr-0100). Screens name them from `runAct.byUserId`, as they name a message's author.
 */
export function runActLine(act: RunActKind): string {
  if (act === 'stopped') return 'The run was stopped.'
  if (act === 'approved') return "The run's request was approved."
  if (act === 'steered') return 'A message joined the run.'
  return "The run's request was denied."
}

export interface RunActInput {
  taskId: string
  runId: string
  act: RunActKind
  byUserId: string
  /** What was approved or denied, in the request card's words: only from `requestPhraseForLine`. */
  what?: string
  /** A steer's message in the task's conversation: a run is steered as often as people write to it. */
  messageId?: string
}

/**
 * What the recorded line may say was approved or denied: the request card's own phrase, only when everyone who reads
 * the task's conversation may read the request. Both are read by whoever stands in the task's project, for a session
 * of that task (`canReachSessionContent`, `readableTaskThread`); a session in someone's own storage is theirs alone,
 * and any other session is not this task's, so neither says what was asked. Commands are counted, never quoted.
 */
export function requestPhraseForLine(
  session: { sessionType: string; taskId: string | null; primaryOwnerType?: string | null; primaryOwnerId?: string | null },
  taskId: string,
  request: unknown,
): string | undefined {
  if (session.sessionType === 'chat' || session.taskId !== taskId || personalSessionOwner(session) !== null) return undefined
  const items = approvalItems(request)
  return items.length > 0 ? approvalRequestPhrase(items) : undefined
}

export interface RunActDeps {
  /** The task's conversation, when it has one that is not closed. */
  threadOf(taskId: string): Promise<{ id: string } | null>
  /** Whether this person's own answer to this run's request is already a message of the thread. */
  answeredInThread(conversationId: string, runId: string, byUserId: string): Promise<boolean>
  write(conversationId: string, input: RunActInput, text: string, at: Date): Promise<void>
}

export async function recordRunAct(input: RunActInput, deps: RunActDeps = liveDeps): Promise<boolean> {
  try {
    const thread = await deps.threadOf(input.taskId)
    if (!thread) return false
    if ((input.act === 'approved' || input.act === 'denied') && await deps.answeredInThread(thread.id, input.runId, input.byUserId)) return false
    await deps.write(thread.id, input, runActLine(input.act), new Date())
    return true
  } catch (err) {
    logger.error(`could not record that ${input.byUserId} ${input.act} run ${input.runId} of task ${input.taskId}`, err)
    return false
  }
}

const liveDeps: RunActDeps = {
  async threadOf(taskId) {
    const row = await prisma.conversation.findUnique({ where: { taskId }, select: { id: true, status: true } })
    return row && row.status !== 'CLOSED' ? { id: row.id } : null
  },
  async answeredInThread(conversationId, runId, byUserId) {
    const ops = await prisma.operation.findMany({ where: { conversationId, runId }, select: { id: true } })
    if (ops.length === 0) return false
    const answers = await prisma.conversationMessage.count({
      where: { conversationId, kind: 'APPROVAL_ANSWER', authorId: byUserId, operationId: { in: ops.map(o => o.id) } },
    })
    return answers > 0
  },
  async write(conversationId, input, text, at) {
    const { message, duplicate } = await appendMessage({
      conversationId, role: 'PLATFORM', kind: 'NOTICE',
      body: {
        text,
        runAct: {
          act: input.act, byUserId: input.byUserId, runId: input.runId, at: at.toISOString(),
          ...(input.what ? { what: input.what } : {}), ...(input.messageId ? { messageId: input.messageId } : {}),
        },
      } as { text: string },
      // One record of each act per run: a run is stopped once, and its one request answered once; each steer once.
      clientMessageId: input.messageId ? `run-act:${input.runId}:${input.act}:${input.messageId}` : `run-act:${input.runId}:${input.act}`,
    })
    if (!duplicate) conversationEvents.message(conversationId, message)
  },
}

/** An outstanding operation as the decision needs it. */
export interface ActedOnWork {
  kind: string
  boundaryType?: string | null
  boundaryId?: string | null
  authorisedById: string
  sourcePlaces: string[]
  channelId: string | null
}

/**
 * Who may stop this work, decided from its row: in a task's conversation anyone who may speak there (the caller has
 * checked); their own work, always; a conversation's worker, any member who can read the channel it works in.
 * `seen` is whether the caller may see the work's record now.
 */
export function stopRefusal(home: string, work: ActedOnWork | null, seen: boolean, userId: string): { status: 403 | 404; message: string } | null {
  if (home === 'TASK') return null
  if (!work || !seen) return { status: 404, message: WORK_NOT_HERE }
  if (work.authorisedById === userId) return null
  if (work.kind === 'WORKER') return null
  return { status: 403, message: WORK_IS_SOMEONE_ELSES }
}

/**
 * Stop's rule, as one decision: why this person may not stop this work, or null when they may. A worker for someone
 * else is stopped only by a member who may work in the project it works in: one who only reads it, the project closed, does not
 * (adr-0102). The act (`requireMayStop`) and the work bar's `mayStop` both ask this, so the bar never guesses.
 */
export async function mayStopRefusal(
  home: string, work: ActedOnWork | null, seen: boolean, userId: string, mayWork: (projectId: string, userId: string) => Promise<boolean>,
): Promise<{ status: 403 | 404; message: string } | null> {
  const refusal = stopRefusal(home, work, seen, userId)
  if (refusal || home === 'TASK') return refusal
  if (work!.authorisedById !== userId && !(await mayStopOthersWorkerIn({ boundaryType: work!.boundaryType ?? null, boundaryId: work!.boundaryId ?? null }, userId, mayWork))) return { status: 403, message: VIEWER_STOPS_NOTHING }
  return null
}

/**
 * Stop's check, at the act: throws as `mayStopRefusal` says. Answering stays the person's own (`requireOwnWork`).
 * Returns whether the work is someone else's worker, so its stop can be recorded.
 */
export async function requireMayStop(
  conversation: { id: string; home: string }, operationId: string, userId: string, deps: { mayWork: typeof mayWorkInProject } = { mayWork: mayWorkInProject },
): Promise<{ othersWorker: boolean }> {
  if (conversation.home === 'TASK') return { othersWorker: false }
  const work = await prisma.operation.findFirst({
    where: { id: operationId, conversationId: conversation.id },
    select: { kind: true, authorisedById: true, sourcePlaces: true, channelId: true, boundaryType: true, boundaryId: true },
  })
  const seen = work ? await maySeeRecord(conversation.id, work, userId) : false
  const refusal = await mayStopRefusal(conversation.home, work, seen, userId, deps.mayWork)
  if (refusal) throw new HttpError(refusal.status, refusal.message)
  return { othersWorker: work!.authorisedById !== userId }
}

export const VIEWER_STOPS_NOTHING = "Stopping someone else's work needs the Member or Admin role where it works."

/** Someone else's worker: the stopper may work in its project; a worker in someone's own space is theirs alone. */
export async function mayStopOthersWorkerIn(
  work: { boundaryType: string | null; boundaryId: string | null }, userId: string, mayWork: (projectId: string, userId: string) => Promise<boolean>,
): Promise<boolean> {
  if (work.boundaryType === 'project' && work.boundaryId) return mayWork(work.boundaryId, userId)
  return false
}

/**
 * Someone else's worker was stopped: a NOTICE beside it recording who stopped it (by id, never by name), written as a card of its operation so
 * it carries the worker's places and shows in its channel, to those who read the worker's work. Never throws.
 */
export async function recordWorkerStop(conversationId: string, operationId: string, byUserId: string): Promise<void> {
  try {
    const { message, duplicate } = await appendMessage({
      conversationId, role: 'PLATFORM', kind: 'NOTICE', operationId,
      body: { text: 'This work was stopped.', runAct: { act: 'stopped', byUserId, operationId, at: new Date().toISOString() } } as { text: string },
      clientMessageId: `run-act:${operationId}:stopped`,
    })
    if (!duplicate) conversationEvents.message(conversationId, message)
  } catch (err) {
    logger.error(`could not record that ${byUserId} stopped operation ${operationId}`, err)
  }
}
