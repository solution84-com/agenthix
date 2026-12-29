/** dispatchClaimed's reason string when a dispatch attempt found the site
 *  unreachable (SC-340) — also drainHeldTasks' own filter value, so the two
 *  stay in lockstep by construction rather than by two separately-typed
 *  string literals. */
export const HELD_FOR_RECONNECT_REASON = 'site unreachable — held for reconnect'

/**
 * RUN_QUEUED, and its run starts once its project's files are on their other machine. It begins as every reason of a
 * paused run does (core's `RUN_PAUSED_REASON_PREFIX`), which is what the drain and a scheduled change's end start again.
 */
export const HELD_FOR_MOVE_REASON = 'Paused for the move of its files to another machine. It starts by itself afterwards.'

/** The RUN_FAILED reason for a task whose site was revoked while it held or ran it. */
export const SITE_REVOKED_REASON = 'Execution Site revoked'

/** A task whose project names no Execution Site can never dispatch; it says so rather than holding its slot. */
export const UNPLACEABLE_REASON = "no Execution Site holds this task's project"

/** The RUN_BLOCKED reason a run ending on a deferred tool request sets. */
export const MANIFEST_BLOCKED_REASON = 'Awaiting tool approval'

/** RUN_QUEUED, asked to start, behind the agent's running task in the same project (the agent's slot in the project): it goes next. */
export const WAITING_FOR_AGENT_REASON = "waiting for this agent's running task in this project to finish"

/** RUN_ACTIVE, but its run is waiting for a free run slot on its Execution Site (the site's limit on runs at once). */
export const WAITING_FOR_SLOT_REASON = 'waiting for a free run slot on its Execution Site'

/** RUN_ACTIVE, but its run starts once there is space on its Execution Site's disk, which is full. */
export const WAITING_FOR_DISK_REASON = "waiting for space on its Execution Site's disk, which is full"

/**
 * RUN_ACTIVE, but its run, on a branch, waits for the other runs in its project's container to end, so the container
 * is made again with the project's code workspaces read-only (live preview spec, *Where the copy lives*).
 */
export const WAITING_FOR_BRANCH_REASON = "waiting for this project's other runs to finish before working on a branch"

/** RUN_ACTIVE, but its run lost touch with its container, and goes on in another once that one is known to have ended. */
export const WAITING_FOR_END_REASON = 'waiting until its last container has stopped, so that two agents never change the same files. It goes on by itself'

/** RUN_ACTIVE, but held by its Execution Site: its run has not started. */
export const isSiteWait = (reason: string | null): boolean =>
  reason === WAITING_FOR_SLOT_REASON || reason === WAITING_FOR_DISK_REASON || reason === WAITING_FOR_BRANCH_REASON || reason === WAITING_FOR_END_REASON

/** A scheduled task that fell due while its project's automation was off (spec §3). */
export const AUTOMATION_OFF_REASON = "scheduled time reached while this project's automation is off — waiting for a person"

/** A scheduled task that fell due with no agent to run it. */
export const NO_AGENT_REASON = 'scheduled time reached, but no agent is assigned'

/** A scheduled task that fell due after whoever set its time stopped working in the project: it never runs as someone else. */
export const SETTER_LEFT_REASON = 'scheduled time reached, but whoever set it can no longer work in this project'

/** A scheduled task that fell due while a connected agent has it. */
export const CONNECTED_AGENT_HAS_IT_REASON = 'scheduled time reached, but a connected agent has this task, so nothing here runs it'

/** A dispatch that found nothing to run (its task gone, or no admin to record the session under): back in the queue. */
export const DISPATCH_DECLINED_REASON = 'the dispatch found nothing to run — left queued'

/**
 * The stored RUN_BLOCKED reason when the person a task is done for can no longer
 * reach its project. One fixed string, matched exactly, like the other stored
 * reasons: the status listener and reassignment both recognise it.
 */
export const LOST_ACCESS_REASON =
  'the person this task is done on behalf of can no longer work in its project — a project admin must choose someone else'

/** A stored reason as it is read out: anyone who works in the project may choose the owner, which the stored words don't say. */
export function reasonAsRead(reason: string | null): string | null {
  return reason === LOST_ACCESS_REASON
    ? 'the person this task is done on behalf of can no longer work in its project. Someone who works in it must choose another owner'
    : reason
}

/**
 * The stored RUN_BLOCKED reason of a start held because someone who can't see the project's work changed what the task
 * says, and no member has read it since (projects/taskWords.ts). Who did is named when it is read.
 */
export const REWORDED_REASON = 'Waiting for you: someone who can’t see this project’s work changed what it says'

/** The stored reason as a member reads it, with the person's name. */
export function rewordedReason(name: string): string {
  return `Waiting for you: ${name} changed what it says`
}

/** The same, as whatever tried to start it is told. */
export const REWORDED_START_NOTE =
  'someone who can’t see this project’s work changed what the task says, and a member has to read it first. It waits for one of them to press Review or Run on its page'

/** Thrown at dispatch for words changed after the claim: the start is held as it would have been there. */
export class TaskRewordedError extends Error {
  constructor(public readonly taskId: string) {
    super(REWORDED_REASON)
    this.name = 'TaskRewordedError'
  }
}

/**
 * The stored RUN_BLOCKED reason of a start held because somebody else made a person the task's owner, and it would run
 * with that person's access before they have read it (projects/owner/changeOwner.ts).
 */
export const NEW_OWNER_REASON = 'Waiting for its new owner to read it'

/** The same, as whatever tried to start it is told. */
export const NEW_OWNER_START_NOTE =
  'it would run with the access of its new owner, who has to read it first. It waits for them to press Review on its page, or for anyone who works in the project to press Run and start it as theirs'

/** The reasons a start is held for somebody to read the task: whatever takes a waiting start away takes these too. */
export const HELD_TO_BE_READ: readonly string[] = [REWORDED_REASON, NEW_OWNER_REASON]

/** Thrown at dispatch for an owner chosen after the claim: the start is held as it would have been there. */
export class TaskOwnerUnreadError extends Error {
  constructor(public readonly taskId: string) {
    super(NEW_OWNER_REASON)
    this.name = 'TaskOwnerUnreadError'
  }
}

/** Why Run is unavailable on a task blocked for lost access: running it again would only be blocked again. */
export const LOST_ACCESS_RUN_REFUSAL =
  'This task cannot be run: the person it is done on behalf of can no longer work in its project. Choose another owner for it first.'

/**
 * The stored RUN_BLOCKED reason while a task's last run waits for another agent's answer (agent conversations,
 * wake.ts): the answer starts its next run, which only finds the task while it still waits this way.
 */
export const WAITING_FOR_ANSWER_REASON = 'Waiting for an answer from another agent'

/** The same, while it waits for a person's answer to a question the run asked (Home and Questions spec, Q14; questions/askedInRun.ts). */
export const WAITING_FOR_PERSON_REASON = 'Waiting for an answer to its question'

/** The two waits an answer ends by starting the next run. Nothing else moves a task off either but *stop waiting*. */
export const ANSWER_WAITS: readonly string[] = [WAITING_FOR_ANSWER_REASON, WAITING_FOR_PERSON_REASON]
export const isAnswerWait = (reason: string | null | undefined): boolean => !!reason && ANSWER_WAITS.includes(reason)

/**
 * Why Run, Run again and Dismiss are refused on a task waiting for an answer: each would move it off that wait, and
 * the answer would then wake no run (or be counted as taken by a run another person started).
 */
export const WAITING_FOR_ANSWER_RUN_REFUSAL =
  'This task is waiting for an answer, and carries on by itself once it has it. Stop it waiting first to run it now. Nothing was changed.'

/** The RUN_FAILED reason when the person who started a run can no longer reach the task's project; anyone on it may run it again. */
export const RUN_PERSON_LOST_ACCESS_REASON = 'the person who started this run can no longer work in its project'

/** Thrown at dispatch for a run its starter can no longer start; the task's own person is unaffected. */
export class RunPersonLostAccessError extends Error {
  constructor(public readonly taskId: string) {
    super(RUN_PERSON_LOST_ACCESS_REASON)
    this.name = 'RunPersonLostAccessError'
  }
}
