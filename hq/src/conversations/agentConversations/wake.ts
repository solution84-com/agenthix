/**
 * The asking run does not sit waiting (the unit's agent conversations spec): it ends its turn, its task waits while
 * an ask is open, and a new run of the task is started with what became of each ask once none is open.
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
import { prisma } from 'wasp/server'
import { agentAskFailureOf } from '@agenthix/core'
import type { RunStatusEvent } from '@agenthix/core'
import { withExecutionState } from '../../projects/executionState'
import { WAITING_FOR_ANSWER_REASON } from '../../agents/taskExecutionReasons'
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
  return waiting > 0 ? { runState: 'RUN_BLOCKED', reason: WAITING_FOR_ANSWER_REASON } : null
}

/** Starts the task again once none of its asks is open. Best effort: a failure leaves the task waiting, and is logged. */
export async function wakeIfAnswered(taskId: string): Promise<void> {
  try {
    const open = await prisma.agentAsk.count({ where: { askingTaskId: taskId, deliveredAt: null, state: { in: [...OPEN] } } })
    if (open > 0) return
    const first = await prisma.agentAsk.findFirst({
      where: { askingTaskId: taskId, deliveredAt: null, state: { in: [...RESOLVED] } }, orderBy: { createdAt: 'asc' }, select: { personId: true, askingStartedBy: true },
    })
    if (!first) return
    const task = await prisma.task.findUnique({ where: { id: taskId }, select: { assignedAgent: true } })
    if (!task?.assignedAgent) return
    // Only a task still waiting for its answers: a run still going is woken by its own end.
    const { count } = await prisma.task.updateMany({
      where: { id: taskId, runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_ANSWER_REASON },
      data: { ...withExecutionState({ runState: 'RUN_QUEUED', runStateReason: null }), queuedByUserId: first.personId },
    })
    if (count !== 1) return
    // Started as the asking run was: a person's start for that person, otherwise as a schedule or an agent started it.
    const startedBy = first.askingStartedBy === 'person' || first.askingStartedBy === 'schedule' ? first.askingStartedBy : 'agent'
    const { taskRunner } = await import('../../agents/TaskRunner')
    await taskRunner.runTask(taskId, task.assignedAgent, startedBy, startedBy === 'person' ? first.personId : null)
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

/** What the woken run is given: its first message, and the asks it carries, to be marked taken once the site has it. */
export type WakeInput = { text: string; askIds: string[]; personId: string }

/**
 * The woken run's first message, or null when no answer of its person waits. Nothing is marked here: an answer is
 * taken only once the site has accepted the run that carries it (`markWakeTaken`), so a dispatch that fails loses none.
 */
export async function wakeInputFor(taskId: string, personId: string | null): Promise<WakeInput | null> {
  if (!personId) return null
  const asks = await prisma.agentAsk.findMany({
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
  return items.length > 0 ? { text: wakeInput(items), askIds: asks.map(a => a.id), personId } : null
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
