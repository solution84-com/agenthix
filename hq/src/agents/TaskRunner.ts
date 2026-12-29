/**
 * TaskRunner
 * ==========
 * Task dispatcher (plan 5d-2 task 9a — the dispatch flip). Claiming
 * (RUN_QUEUED → RUN_ACTIVE), per-(agent, project) serialisation and
 * trigger-next live here. `dispatchClaimed()` dispatches to site via
 * `dispatchService.dispatchTaskRun` and returns as soon as the dispatch is
 * acknowledged — it does not wait for the run to finish. The run's end, which
 * settles the run state, arrives in the status listener
 * (`taskStatusListener.ts`), driven by `run.status` frames relayed through
 * `siteEventHandler`. Every run this module dispatches executes on site;
 * nothing here runs a turn in-process.
 *
 * The run state is the system's alone (agents own schedule spec §6): nothing
 * an agent does to its task — moving it, finishing it — changes it.
 *
 * Concurrency model (see docs/domains/agents/task-execution-concurrency.md):
 *   - Atomic claim: RUN_QUEUED → RUN_ACTIVE under a database lock on the
 *     (agent, project) pair (taskSlotClaim.ts): one RUN_ACTIVE task at a
 *     time per pair; a start asked for while the slot is held stays RUN_QUEUED,
 *     marked as asked for
 *   - Trigger-next: when a run ends, the first task in the agent's line in the
 *     project (rank order) goes ahead; a failure never holds the line (N3)
 *
 * Work starts only by an explicit act (adr-0175). Called by:
 *   - runTask action (a person's Run on one task)
 *   - an agent's Start and Start all agents (projects/agentStart.ts)
 *   - the run_task tool, and create_task asked to start (an agent, in a run a person started)
 *   - the scheduler, for a start time (automation/scheduledStart.ts)
 *   - drainHeldTasks (this module), on site reconnect and on each of its reports
 */
import { withExecutionState } from '../projects/executionState'
import { prisma } from 'wasp/server'
import type { Agent, Prisma } from '@prisma/client'
import { RUN_PAUSED_REASON_PREFIX } from '@agenthix/core'
import { Logger } from '../server/utils/logger'
import { SiteUnreachableError } from '../storage/workspaceStore'
import { ProjectFilesUnreachedError } from '../sites/siteUnreachable'
import * as dispatchService from './dispatchService'
import {
  DISPATCH_DECLINED_REASON, HELD_FOR_MOVE_REASON, HELD_FOR_RECONNECT_REASON, NEW_OWNER_REASON, NEW_OWNER_START_NOTE, REWORDED_REASON, REWORDED_START_NOTE, RunPersonLostAccessError, TaskOwnerUnreadError, TaskRewordedError,
} from './taskExecutionReasons'
import { OnBehalfOfLostAccessError, LOST_ACCESS_REASON } from '../projects/taskOnBehalfOf'
import { registerTaskStatusListener } from './taskStatusListener'
import { registerTaskSessionApprovalListener } from './taskSessionApproval'
import { failTasksForRevokedSite } from './revokedSiteSweep'
import { tasksRunOnSite } from '../projects/personalProject'
import { isLockedOn, projectsHeldOn } from '../sites/filesAway'
import { registerActiveRunTracker } from '../sites/activeRunTracker'
import { claimNext, claimTask, tellHeldUnread, tellNewOwner } from './taskSlotClaim'
import { explicitStarterOf, type ExplicitStarter } from './agentLineOrder'
import * as siteRuntimeStore from '../sessions/siteRuntimeStore'
import { markTaskNotificationsHandled } from '../notifications/handled'
import { nudgeScheduler } from '../automation/schedulerNudge'
import { notifyBoardsOfTasks } from '../projects/boardNotify'
import { scheduledChangeHold } from '../sites/scheduled/runHold'
import { startEnds } from './startsUnderWay'
import { numberTaskRun } from '../server/controlplane/taskRunResults'
import { personActor, recordTaskActivity, type TaskActor } from '../projects/taskActivity'

export {
  HELD_FOR_RECONNECT_REASON,
  SITE_REVOKED_REASON,
  UNPLACEABLE_REASON,
  MANIFEST_BLOCKED_REASON,
} from './taskExecutionReasons'

const logger = new Logger('TaskRunner')

function holdsForReconnect(err: unknown): boolean {
  return err instanceof SiteUnreachableError && !err.revoked
}

/**
 * What `runTask` did: dispatched it, left it queued behind the agent's running
 * task (it goes next), found it not pending, or could not start it (the run
 * state then says why: failed, blocked, or held for its site's reconnect).
 */
export type RunTaskOutcome = 'started' | 'waiting' | 'skipped' | 'failed'

export type RunTaskResult = { outcome: RunTaskOutcome; reason?: string }

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** The task is still the claim this dispatch made: RUN_ACTIVE, with no run recorded yet. */
const STILL_CLAIMED = { runState: 'RUN_ACTIVE', runId: null } as const

export class TaskRunner {
  /**
   * Start this task now, for whoever asked (a person, a start time, an agent's
   * tool, or the reconnect drain with its stored starter). `personId` is the
   * person a person's start is on behalf of.
   *
   * Claims it under the (agent, project) lock (`taskSlotClaim.ts`):
   * free, the task steps to RUN_ACTIVE and is dispatched; held, it stays
   * RUN_QUEUED, asked to start, and goes ahead with the same `startedBy` when
   * the agent's running task ends, in rank order. Only a queued task of this
   * agent may be started; anything else is skipped. Fire-and-forget safe —
   * callers may void this.
   */
  async runTask(taskId: string, agent: Agent, startedBy: ExplicitStarter = 'person', personId?: string | null): Promise<RunTaskResult> {
    const task = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true, queuedByUserId: true, assignedAgent: true } })
    if (!task) {
      logger.warn(`TaskRunner: task ${taskId} not found — skipping`)
      return { outcome: 'skipped' }
    }
    // Reassigned since the caller read it: it is the new agent's line now, never run as the agent it left.
    if (task.assignedAgent && task.assignedAgent.id !== agent.id) {
      logger.info(`TaskRunner: task ${taskId} is now ${task.assignedAgent.handle}'s — its line takes it`)
      await this.triggerNext(task.assignedAgent, task.projectId)
      return { outcome: 'skipped' }
    }
    // A person's start is on their behalf. Unnamed, it is whoever just queued it —
    // the Run action queues it as them before it calls this; null names nobody.
    const person = personId === undefined ? task.queuedByUserId : personId
    const claim = await claimTask(taskId, agent.id, task.projectId, startedBy, person)
    if (claim === 'skipped') {
      logger.info(`TaskRunner: task ${taskId} has no run pending — skipping (already started, or withdrawn)`)
      return { outcome: 'skipped' }
    }
    if (claim === 'held') {
      logger.info(`TaskRunner: task ${taskId} was reworded by someone who can't see the work — held until a member reads it`)
      return { outcome: 'failed', reason: REWORDED_START_NOTE }
    }
    if (claim === 'heldForOwner') {
      logger.info(`TaskRunner: task ${taskId} would run as an owner somebody else chose — held until they read it`)
      return { outcome: 'failed', reason: NEW_OWNER_START_NOTE }
    }
    if (claim === 'waiting') {
      logger.info(`TaskRunner: agent ${agent.handle} already running a task in project ${task.projectId} — task ${taskId} goes next`)
      return { outcome: 'waiting' }
    }
    return this.dispatchClaimed(taskId, agent, startedBy)
  }

  /**
   * Start the first task in the agent's line in the project, if its slot is free, and wait for its dispatch. Null
   * when the slot is held or the line is empty.
   */
  async startNext(agent: Agent, projectId: string): Promise<({ id: string; startedBy: ExplicitStarter } & RunTaskResult) | null> {
    const next = await claimNext(agent.id, projectId)
    if (!next) return null
    logger.info(`TaskRunner: starting task ${next.id} for agent ${agent.handle} (${next.startedBy})`)
    return { id: next.id, startedBy: next.startedBy, ...(await this.dispatchClaimed(next.id, agent, next.startedBy)) }
  }

  /**
   * Dispatch a task already stepped to RUN_ACTIVE (by `claimTask` or `claimNext`, from runTask
   * or trigger-next), and record the run it was given — the run whose end may
   * settle its run state (taskStatusListener.ts).
   *
   * The catch below distinguishes two failure shapes (SC-340): a
   * `SiteUnreachableError` (the dispatch itself never reached site) returns
   * the task to RUN_QUEUED with a held-for-reconnect reason rather than
   * RUN_FAILED — `drainHeldTasks` re-runs it once the site reconnects, through
   * the ordinary claim path so serialisation still applies. A revoked site's
   * error is not held — that site never reconnects — so it takes the same
   * path as every other error: RUN_FAILED + reason, then trigger-next (a
   * dispatch that failed for a reason unrelated to reachability leaves
   * nothing to wait for). The held branch does NOT call triggerNext — the
   * next waiting task for this (agent, project) pair would almost certainly
   * hit the same unreachable site, so the project's queue stays paused until
   * the reconnect hook resumes it, rather than cascading through the same
   * failure task-by-task. A project whose files move to another machine is
   * held the same way, with its own reason.
   *
   * Every write is conditional on the claim still standing, so a Stop or a
   * loss of access that landed during the dispatch is never overwritten.
   */
  private async dispatchClaimed(taskId: string, agent: Agent, startedBy: ExplicitStarter): Promise<RunTaskResult> {
    try {
      return await this.handOver(taskId, agent, startedBy)
    } finally {
      startEnds(taskId)
    }
  }

  private async handOver(taskId: string, agent: Agent, startedBy: ExplicitStarter): Promise<RunTaskResult> {
    // No new run starts on what a scheduled change is about to affect, nor in a project whose files move to another
    // machine; it waits, and starts when that is done.
    const hold = await this.heldBack(taskId)
    if (hold) {
      await this.settleClaim(taskId, 'RUN_QUEUED', hold)
      return { outcome: 'failed', reason: hold }
    }
    let dispatched: { runId: string; sessionId: string } | null
    try {
      dispatched = await dispatchService.dispatchTaskRun(taskId, agent, startedBy)
    } catch (err: unknown) {
      if (err instanceof OnBehalfOfLostAccessError) {
        logger.warn(`TaskRunner: task ${taskId} is on behalf of someone without access to its project — blocked`)
        await this.settleClaim(taskId, 'RUN_BLOCKED', LOST_ACCESS_REASON)
        await this.triggerNext(agent, await this.getProjectId(taskId))
        return { outcome: 'failed', reason: LOST_ACCESS_REASON }
      }
      if (err instanceof TaskRewordedError) {
        logger.info(`TaskRunner: task ${taskId} was reworded as it started — held until a member reads it`)
        await this.settleClaim(taskId, 'RUN_BLOCKED', REWORDED_REASON)
        await tellHeldUnread(taskId)
        await this.triggerNext(agent, await this.getProjectId(taskId))
        return { outcome: 'failed', reason: REWORDED_START_NOTE }
      }
      if (err instanceof TaskOwnerUnreadError) {
        logger.info(`TaskRunner: task ${taskId} was given another owner as it started — held until they read it`)
        await this.settleClaim(taskId, 'RUN_BLOCKED', NEW_OWNER_REASON)
        await tellNewOwner(taskId)
        await this.triggerNext(agent, await this.getProjectId(taskId))
        return { outcome: 'failed', reason: NEW_OWNER_START_NOTE }
      }
      if (err instanceof RunPersonLostAccessError) {
        logger.warn(`TaskRunner: the person who started task ${taskId} has lost access to its project — not run`)
        await this.settleClaim(taskId, 'RUN_FAILED', err.message)
        await this.triggerNext(agent, await this.getProjectId(taskId))
        return { outcome: 'failed', reason: err.message }
      }
      if (holdsForReconnect(err)) {
        const reason = err instanceof ProjectFilesUnreachedError && err.moving ? HELD_FOR_MOVE_REASON : HELD_FOR_RECONNECT_REASON
        logger.warn(`TaskRunner: task ${taskId} not taken by its site: ${reason}`)
        await this.settleClaim(taskId, 'RUN_QUEUED', reason)
        return { outcome: 'failed', reason }
      }
      logger.error(`TaskRunner: error dispatching task ${taskId}: ${messageOf(err)}`)
      await this.settleClaim(taskId, 'RUN_FAILED', messageOf(err))
      await this.triggerNext(agent, await this.getProjectId(taskId))
      return { outcome: 'failed', reason: messageOf(err) }
    }

    if (!dispatched) {
      await this.settleClaim(taskId, 'RUN_QUEUED', null)
      return { outcome: 'failed', reason: DISPATCH_DECLINED_REASON }
    }

    // Dispatched — the task stays RUN_ACTIVE until its run's end arrives as a
    // run.status frame (taskStatusListener.ts), which also starts the next one.
    // A frame that beat this acknowledgement has already settled it, and the
    // write below then matches nothing.
    const { count } = await prisma.task.updateMany({ where: { id: taskId, ...STILL_CLAIMED }, data: { runId: dispatched.runId } })
    if (count === 0 && (await this.stoppedDuringDispatch(taskId, dispatched.runId))) return { outcome: 'skipped' }
    await this.recordStart(taskId, dispatched, startedBy)
    // The task's run has moved on: what it waited on a person for is no longer waiting.
    await markTaskNotificationsHandled(taskId)
    return { outcome: 'started' }
  }

  /**
   * The run has started: it gets its number, and the task's activity says who started it — the person, or the
   * agent whose tool did; a start time is HQ's.
   */
  /**
   * A Stop (the task's, its agent's, or every run's) that landed while the dispatch was on its way finds no run to
   * cancel yet and leaves the task with no run pending. The run the site has just started is then nobody's to keep:
   * it is cancelled here, so a stopped task never runs on. A frame that beat the acknowledgement recorded this run,
   * and is left alone. Returns whether the run was cancelled.
   */
  private async stoppedDuringDispatch(taskId: string, runId: string): Promise<boolean> {
    const now = await prisma.task.findUnique({ where: { id: taskId }, select: { runId: true } })
    if (now?.runId === runId) return false
    try {
      await siteRuntimeStore.cancelRun(await dispatchService.resolveSiteIdForTask(taskId), runId, undefined, 'HQ')
      logger.info(`TaskRunner: task ${taskId} was stopped while run ${runId} was being dispatched — cancelled it`)
    } catch (err) {
      logger.error(`TaskRunner: could not cancel run ${runId} of stopped task ${taskId}: ${messageOf(err)}`)
    }
    return true
  }

  private async recordStart(taskId: string, run: { runId: string; sessionId: string }, startedBy: ExplicitStarter): Promise<void> {
    try {
      const siteId = await dispatchService.resolveSiteIdForTask(taskId)
      const number = await numberTaskRun({ runId: run.runId, siteId, sessionId: run.sessionId, taskId })
      const task = await prisma.task.findUnique({ where: { id: taskId }, select: { runOnBehalfOfUserId: true, queuedByUserId: true, queuedViaConnection: true, queuedByAgentId: true } })
      const actor: TaskActor = startedBy === 'person' && task?.runOnBehalfOfUserId ? personActor(task.runOnBehalfOfUserId, task.queuedByUserId === task.runOnBehalfOfUserId ? task.queuedViaConnection : null)
        : startedBy === 'agent' && task?.queuedByAgentId ? { kind: 'agent', agentId: task.queuedByAgentId }
        : null
      await recordTaskActivity({ taskId, kind: 'RUN_STARTED', actor, runId: run.runId, detail: { number, startedBy } })
    } catch (err) {
      logger.error(`TaskRunner: could not number run ${run.runId} of task ${taskId}: ${messageOf(err)}`)
    }
  }

  private async heldBack(taskId: string): Promise<string | null> {
    try {
      const siteId = await dispatchService.resolveSiteIdForTask(taskId)
      const change = await scheduledChangeHold(siteId)
      if (change) return change.reason
      const projectId = await this.getProjectId(taskId)
      return projectId && await isLockedOn(siteId, projectId) ? HELD_FOR_MOVE_REASON : null
    } catch {
      // No site to resolve: dispatch itself says why, below.
      return null
    }
  }

  private async settleClaim(taskId: string, runState: 'RUN_QUEUED' | 'RUN_BLOCKED' | 'RUN_FAILED', reason: string | null): Promise<void> {
    const { count } = await prisma.task.updateMany({ where: { id: taskId, ...STILL_CLAIMED }, data: withExecutionState({ runState, runStateReason: reason }) })
    if (count === 1) await notifyBoardsOfTasks([taskId])
  }

  /**
   * After a task's run ends — finished, failed, blocked or stopped — the agent's
   * slot in the project is free: the first task in its line goes ahead at once,
   * with what started it. A failure never holds the line (N3). The scheduler is
   * nudged, for the routines a run's end concerns. Not `private` — the status
   * listener and the revoked-site sweep call it once a task's terminal state
   * lands, and they live outside this class.
   */
  async triggerNext(agent: Agent, projectId: string | null): Promise<void> {
    if (!projectId) return

    const next = await claimNext(agent.id, projectId)
    if (next) {
      logger.info(`TaskRunner: trigger-next — starting task ${next.id} for agent ${agent.handle}`)
      void this.dispatchClaimed(next.id, agent, next.startedBy)
    }
    nudgeScheduler()
  }

  private async getProjectId(taskId: string): Promise<string | null> {
    const t = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true } })
    return t?.projectId ?? null
  }

  /**
   * Held for the site, or paused with nothing that holds it any more, less those whose project's files it can't reach
   * yet or that move to another machine (sites/filesAway.ts). A scheduled change starts again what waits for it.
   */
  private async startableHeldTasks(siteId: string): Promise<Prisma.TaskWhereInput> {
    const paused = await scheduledChangeHold(siteId) ? [] : [{ runStateReason: { startsWith: RUN_PAUSED_REASON_PREFIX } }]
    return {
      AND: [
        tasksRunOnSite(siteId),
        { runState: 'RUN_QUEUED', projectId: { notIn: await projectsHeldOn(siteId) } },
        { OR: [{ runStateReason: HELD_FOR_RECONNECT_REASON }, ...paused] },
      ],
    }
  }

  async hasHeldTasks(siteId: string): Promise<boolean> {
    return (await prisma.task.findFirst({ where: await this.startableHeldTasks(siteId), select: { id: true } })) !== null
  }

  /**
   * Re-runs tasks left RUN_QUEUED after a prior dispatch found the site
   * unreachable or their project's files moving (dispatchClaimed's catch above), or after their run paused —
   * fired once that site reconnects, or reports that the project's files can be reached (`sites/channel/index.ts`'s
   * `onSiteConnected` and `onSiteReported`, after `reconcileService.reconcileSite`'s own sweep).
   * Selection mirrors reconcileService's own — the task's project's
   * executionSite, which is the one answer dispatch itself reaches, so this
   * drain and dispatch can never disagree about which site a held task
   * belongs to. Re-runs each through the ordinary `runTask` claim path,
   * not a direct dispatch, so per-(agent, project) serialisation still
   * governs which of several held tasks actually goes first.
   */
  async drainHeldTasks(siteId: string): Promise<void> {
    const held = await prisma.task.findMany({ where: await this.startableHeldTasks(siteId), include: { assignedAgent: true } })
    for (const task of held) {
      if (!task.assignedAgent) {
        logger.warn(`TaskRunner: held task ${task.id} has no assignedAgent — skipping drain`)
        continue
      }
      const startedBy = explicitStarterOf(task.runStartedBy)
      // Nothing that no one started is ever run: a held task without an explicit starter is taken out of line.
      if (!startedBy) {
        await prisma.task.updateMany({
          where: { id: task.id, runState: 'RUN_QUEUED', runStateReason: task.runStateReason },
          data: { ...withExecutionState({ runState: 'RUN_NONE', runStateReason: null }), runStartedBy: null },
        })
        continue
      }
      void this.runTask(task.id, task.assignedAgent, startedBy, task.runOnBehalfOfUserId)
    }
  }

  /**
   * Fails every task held for, or running on, a site that was just revoked —
   * see `revokedSiteSweep.ts`. Frees each failed running task's slot through
   * `triggerNext`.
   */
  async failTasksForRevokedSite(siteId: string): Promise<void> {
    await failTasksForRevokedSite(siteId, (agent, projectId) => this.triggerNext(agent, projectId))
  }
}

export const taskRunner = new TaskRunner()

registerTaskStatusListener((agent, projectId) => taskRunner.triggerNext(agent, projectId))
registerTaskSessionApprovalListener()
registerActiveRunTracker()
