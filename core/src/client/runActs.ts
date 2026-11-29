/**
 * Someone acting on someone else's run (collaboration, someone else's run): every stop, steer, approval and denial of a
 * task's run is recorded in the task's conversation, and a conversation's worker stopped by someone other than its
 * person is recorded beside it, each as a NOTICE. `byUserId` is who did it; `text` never holds a name (erasing a
 * person leaves none behind), so a client names them from `byUserId` as it names a message's author, and an erased
 * person reads as a former member. A client that does not know `runAct` shows `text` as a quiet line.
 */
import type { NoticeBody } from './conversation.js'

/** Since 1.9: `steered`, a person's message joined the run while it was going (`steerTaskRun`). */
export type RunActKind = 'stopped' | 'approved' | 'denied' | 'steered'

export type RunAct = {
  act: RunActKind
  byUserId: string
  /** The task's run acted on. */
  runId?: string
  /** A conversation's worker stopped by someone else: its operation (only `stopped`). */
  operationId?: string
  /** When it was done, ISO 8601. */
  at: string
  /**
   * Since 1.9: what was approved or denied, in the request card's own words ("fetch a web page and run one
   * command"), as the end of "Sam approved the request to …". Only where every reader of the line may read the
   * request; never a command's text.
   */
  what?: string
  /** Since 1.9, on `steered`: the person's message that joined the run, in the same conversation. */
  messageId?: string
}

/** A NOTICE's body, when it records an act on someone else's run. */
export type RunActBody = NoticeBody & { runAct?: RunAct }

/**
 * `steerTaskRun` (since 1.9): a person's message into the task's run that is going, from the task page's Steer. It
 * joins that run, which stays its starter's, and the task's conversation under its sender. `clientMessageId` makes it
 * safe to send again.
 */
export type SteerTaskRunArgs = { taskId: string; text: string; clientMessageId: string }

/** Delivered into the run: the message in the task's conversation, when the task has one open. */
export type SteerTaskRunResult = { delivered: true; messageId: string | null }

/**
 * Whether the viewer may steer the task's run going now, for the task page: `null` when they may; otherwise why not,
 * in words a screen shows. Steer is offered only where this is null.
 */
export type SteerRefusal = string | null
