/**
 * The asking run does not sit waiting (the unit's agent conversations spec): it ends its turn, its task waits while
 * an ask is open, and a new run of the task is started with what became of each ask once none is open.
 *
 * What a run asked a person (Home and Questions spec, Q14; questions/askedInRun.ts) waits, wakes and is given the same way, so a task
 * that asked both carries on once, with all of it.
 *
 * - `answersAwaitedBy`: where a task run's end settles while its asks are undelivered (taskStatusListener.ts):
 *   blocked, waiting for an answer, its session kept, instead of finished and archived.
 * - `wakeIfAnswered`: once no ask of the task is open, queues the task again for the person of its asks and starts
 *   it through the task runner's claim, so the one-run-per-agent rule and every start check apply. Conditional on
 *   the task still waiting, so two wakes start one run.
 * - `wakeInputFor`: the woken run's first message (dispatchService.ts), taking each answer once: an answer from the
 *   asking run's own place, as it was written; for one not given, only that it is not there. Nothing of an ask
 *   across places is ever given, whatever its stored state (askState.ts).
 */
import { startedForAPerson } from '../../agents/agentLineOrder'
import type { Prisma, TaskState } from '@prisma/client'
import { prisma } from 'wasp/server'
import { agentAskFailureOf } from '@agenthix/core'
import type { RunStatusEvent } from '@agenthix/core'
import { notifyBoardsOfTasks } from '../../projects/boardNotify'
import { withExecutionState } from '../../projects/executionState'
import { ANSWER_WAITS, WAITING_FOR_ANSWER_REASON, WAITING_FOR_PERSON_REASON } from '../../agents/taskExecutionReasons'
import { answersToGive, awaitsPeople, claimAnswers, markGiven } from '../../questions/askedInRun'
import { appendMessage, toMessageView } from '../store/messages'
import { Logger } from '../../server/utils/logger'
import { wakeInput, type WakeItem } from './words'
import { agentAskChanged } from './askEvents'

const logger = new Logger('AgentConversations')

export { WAITING_FOR_ANSWER_REASON }
const OPEN = ['ASKED'] as const
// With the held answer's states, still stored on asks made before it was removed: each is given as not there.
const RESOLVED = ['ANSWERED', 'FAILED', 'CANCELLED', 'HELD', 'LET_IN', 'KEPT_OUT'] as const

/** The run state a run's end settles its task at while its asks wait; null when nothing waits, or the run did not end well. */
export async function answersAwaitedBy(taskId: string, e: Pick<RunStatusEvent, 'status' | 'manifestPending'>): Promise<{ runState: 'RUN_BLOCKED'; reason: string } | null> {
  if (e.manifestPending || e.status !== 'COMPLETED') return null
  const waiting = await prisma.agentAsk.count({ where: { askingTaskId: taskId, deliveredAt: null, state: { in: [...OPEN, ...RESOLVED] } } })
  if (waiting > 0) return { runState: 'RUN_BLOCKED', reason: WAITING_FOR_ANSWER_REASON }
  return (await awaitsPeople(taskId)) ? { runState: 'RUN_BLOCKED', reason: WAITING_FOR_PERSON_REASON } : null
}

/**
 * Whether the task was moved to Done, or back to Backlog, after the run that asked began. One that was run while it was
 * there, and stayed, is still at work.
 */
async function putAside(taskId: string, task: { state: TaskState; doneAt: Date | null; runId: string | null }): Promise<boolean> {
  if (task.state !== 'DONE' && task.state !== 'BACKLOG') return false
  const run = task.runId ? await prisma.runResult.findUnique({ where: { runId: task.runId }, select: { createdAt: true } }) : null
  if (!run) return false
  if (task.state === 'DONE') return task.doneAt !== null && task.doneAt >= run.createdAt
  const moves = await prisma.taskActivity.findMany({ where: { taskId, kind: 'MOVED', createdAt: { gte: run.createdAt } }, select: { detail: true } })
  const left = moves.flatMap(m => (m.detail as { fromColumnId?: string | null }).fromColumnId ?? [])
  return (await prisma.typeColumn.count({ where: { id: { in: left }, state: { not: 'BACKLOG' } } })) > 0
}

/** Every task that waits for an answer, looked at again: a stop of hq between an answer and its wake leaves one waiting for nothing. */
export async function wakeWaiting(where: Prisma.TaskWhereInput = {}): Promise<void> {
  const waiting = await prisma.task.findMany({ where: { ...where, runState: 'RUN_BLOCKED', runStateReason: { in: [...ANSWER_WAITS] } }, select: { id: true } })
  for (const t of waiting) await wakeIfAnswered(t.id, false)
}

/**
 * Starts the task again once none of its asks, nor a person's question that holds it up, is open. `waitForStart`: false
 * for a person's press, which is done once the task is in line. Best effort: a failure leaves the task waiting, and is
 * logged.
 */
export async function wakeIfAnswered(taskId: string, waitForStart = true): Promise<void> {
  try {
    // In a closed project nothing runs, and everything waits as it is until it is reopened (questions/unseen.ts).
    if (await prisma.task.count({ where: { id: taskId, project: { closedAt: { not: null } } } })) return
    const open = await prisma.agentAsk.count({ where: { askingTaskId: taskId, deliveredAt: null, state: { in: [...OPEN] } } })
    if (open > 0) return
    const first = await prisma.agentAsk.findFirst({
      where: { askingTaskId: taskId, deliveredAt: null, state: { in: [...RESOLVED] } }, orderBy: { createdAt: 'asc' }, select: { personId: true, askingStartedBy: true },
    })
    const people = await claimAnswers(taskId)
    if (people === 'open') {
      // The other agents have answered, and a person has not: it waits for them now, and says so.
      await prisma.task.updateMany({ where: { id: taskId, runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_ANSWER_REASON }, data: { runStateReason: WAITING_FOR_PERSON_REASON } })
      return
    }
    if (!first && people === 'none') return
    const task = await prisma.task.findUnique({ where: { id: taskId }, select: { assignedAgent: true, archived: true, runStartedBy: true, runOnBehalfOfUserId: true, state: true, doneAt: true, runId: true } })
    if (!task) return
    if (!task.assignedAgent || task.archived || (await putAside(taskId, task))) {
      // Its agent was taken off, or it was archived or put aside, while it waited: nothing carries on, and the next run is given what was said.
      await prisma.task.updateMany({ where: { id: taskId, runState: 'RUN_BLOCKED', runStateReason: { in: [...ANSWER_WAITS] } }, data: withExecutionState({ runState: 'RUN_NONE', runStateReason: null }) })
      await notifyBoardsOfTasks([taskId])
      return
    }
    // For the person of the run that asked: an ask says who, and a waiting task still holds it from that run's claim.
    const personId = first ? first.personId : task.runOnBehalfOfUserId
    const asker = first ? first.askingStartedBy : task.runStartedBy
    // A person's start that is nobody's now: whoever made it has left. It would use the access of the task's owner, who
    // didn't start it, so they read the task first (Home and Questions, O7).
    const starterLeft = personId === null && startedForAPerson(asker)
    // Only a task still waiting for its answers: a run still going is woken by its own end.
    const { count } = await prisma.task.updateMany({
      where: { id: taskId, runState: 'RUN_BLOCKED', runStateReason: { in: [...ANSWER_WAITS] } },
      data: { ...withExecutionState({ runState: 'RUN_QUEUED', runStateReason: null }), queuedByUserId: personId, queuedViaConnection: null, ...(starterLeft ? { ownerUnread: true } : {}) },
    })
    if (count !== 1) return
    // Started as the asking run was: a person's start, or a time they set, for that person; otherwise as an agent started it.
    const startedBy = asker === 'person' || asker === 'schedule' ? asker : 'agent'
    const { taskRunner } = await import('../../agents/TaskRunner')
    const started = taskRunner.runTask(taskId, task.assignedAgent, startedBy, startedForAPerson(startedBy) ? personId : null)
    if (waitForStart) await started
    else void started.catch(err => logger.error(`could not start task ${taskId} with its answers`, err))
  } catch (err) {
    logger.error(`could not wake task ${taskId} with its answers`, err)
  }
}

async function messageText(id: string | null): Promise<string | null> {
  if (!id) return null
  const row = await prisma.conversationMessage.findUnique({ where: { id } })
  if (!row) return null
  const view = toMessageView(row)
  return view.kind === 'TEXT' ? view.body.text : null
}

/**
 * What the woken run is given: its first message, and the asks and questions it carries, to be marked taken once the
 * site has it. `carriesOn`: the task waited for them, so this is all the run is told; without it they go with a run
 * somebody started for another reason.
 */
export type WakeInput = { text: string; askIds: string[]; questionIds: string[]; carriesOn: boolean }

/**
 * The woken run's first message, or null when no answer waits: another agent's only for its person, a person's for any
 * run of the task, since everyone who works in the project reads it. Nothing is marked here: an answer is
 * taken only once the site has accepted the run that carries it (`markWakeTaken`), so a dispatch that fails loses none.
 */
export async function wakeInputFor(taskId: string, personId: string | null): Promise<WakeInput | null> {
  const asks = personId === null ? [] : await prisma.agentAsk.findMany({
    where: { askingTaskId: taskId, personId, deliveredAt: null, state: { in: [...RESOLVED] } }, orderBy: { createdAt: 'asc' },
  })
  const items: WakeItem[] = []
  for (const ask of asks) {
    const agent = (await prisma.agent.findUnique({ where: { id: ask.askedAgentId }, select: { name: true } }))?.name ?? 'The other agent'
    const text = ask.state === 'ANSWERED' && ask.place === ask.askingPlace ? await messageText(ask.answerMessageId) : null
    items.push(text !== null ? { kind: 'answer', agent, text }
      : ask.state === 'FAILED' ? { kind: 'failed', agent, reason: agentAskFailureOf(ask.failureReason) ?? 'run_failed' }
      : { kind: 'not-given', agent })
  }
  const answers = await answersToGive(taskId)
  for (const a of answers) items.push({ kind: 'person', answer: a })
  if (items.length === 0) return null
  const carriesOn = asks.length > 0 || answers.some(a => a.holdsUpWork)
  return { text: wakeInput(items, carriesOn), askIds: asks.map(a => a.id), questionIds: answers.map(a => a.id), carriesOn }
}

/**
 * The site has accepted the run that carries these answers, its first message stored with the run: each is taken,
 * once, and the agent conversation says the asking run carried on. Answers of another person than the run's are
 * not waited for again: they never enter this run, and their person's run has ended. Best effort past the dispatch.
 */
export async function markWakeTaken(taskId: string, woken: WakeInput | null, runPersonId: string | null): Promise<void> {
  try {
    if (runPersonId) {
      await prisma.agentAsk.updateMany({ where: { askingTaskId: taskId, personId: { not: runPersonId }, deliveredAt: null, state: { in: [...RESOLVED] } }, data: { deliveredAt: new Date() } })
    }
    if (!woken) return
    if (woken.questionIds.length > 0) await markGiven(woken.questionIds)
    for (const id of woken.askIds) {
      const { count } = await prisma.agentAsk.updateMany({ where: { id, deliveredAt: null }, data: { deliveredAt: new Date() } })
      if (count !== 1) continue
      agentAskChanged(taskId, id)
      const ask = await prisma.agentAsk.findUnique({ where: { id }, select: { conversationId: true, askedAgentId: true, state: true } })
      if (!ask) continue
      const agent = (await prisma.agent.findUnique({ where: { id: ask.askedAgentId }, select: { name: true } }))?.name ?? 'the other agent'
      const carried = ask.state === 'ANSWERED'
      await appendMessage({
        conversationId: ask.conversationId, role: 'PLATFORM', kind: 'NOTICE', alsoFrom: [], onlyFrom: true,
        body: { text: carried ? `The asking run carried on with ${agent}'s answer.` : `The asking run carried on without ${agent}'s answer.` },
      })
    }
  } catch (err) {
    logger.warn(`could not mark the answers of task ${taskId} as taken: ${err instanceof Error ? err.message : String(err)}`)
  }
}
