/**
 * An answering run's end, into its ask (the unit's agent conversations spec). An agent asks only agents in its run's
 * own project, so an answer is written in the main conversation, named by the agent that gave it and labelled with
 * that project, and goes straight back (ANSWERED).
 *
 * An ask whose worker was in another place than the asking run's (asked before asks across places were removed) has
 * nothing of its answer written or given: it is CANCELLED, and the run is woken without it.
 *
 * Only a frame from the site that holds the worker, for a run of an ask still asked, moves anything; every move is
 * conditional on the state it moves from, so a duplicate or late frame changes nothing.
 */
import { prisma } from 'wasp/server'
import type { RunStatusEvent } from '@agenthix/core'
import * as siteRuntimeStore from '../../sessions/siteRuntimeStore'
import { resolveSiteIdForSession } from '../../agents/dispatchSiteResolution'
import { onRunStatus } from '../../sites/channel/siteEventHandler'
import { appendMessage } from '../store/messages'
import { capText, NO_SUMMARY } from '../work/workers/runReads'
import { Logger } from '../../server/utils/logger'
import { wakeIfAnswered } from './wake'
import { failureOfFrame } from './failures'
import { agentAskChanged } from './askEvents'

const logger = new Logger('AgentConversations')

type Frame = Pick<RunStatusEvent, 'runId' | 'sessionId' | 'status' | 'manifestPending'> & Partial<Pick<RunStatusEvent, 'resource'>>

/** Applies one frame of a run to the ask whose answer it is; false when the run is no ask's answer. */
export async function applyAnswerFrame(e: Frame, siteId: string, wake: (taskId: string) => Promise<unknown> = wakeIfAnswered): Promise<boolean> {
  // By its run, or, before the dispatch's answer wrote the run back, by its worker's session (one ask runs there at a time).
  const ask = await prisma.agentAsk.findFirst({ where: { state: 'ASKED', OR: [{ answeringRunId: e.runId }, ...(e.sessionId ? [{ answeringSessionId: e.sessionId, answeringRunId: null }] : [])] } })
  if (!ask) return false
  if (!ask.answeringRunId) await prisma.agentAsk.updateMany({ where: { id: ask.id, answeringRunId: null }, data: { answeringRunId: e.runId } })
  const session = ask.answeringSessionId ? await prisma.agentSession.findUnique({ where: { id: ask.answeringSessionId } }) : null
  if (!session || (await resolveSiteIdForSession(session)) !== siteId) {
    logger.warn(`answer frame for run ${e.runId} came from site ${siteId}, which does not hold its worker: dropped`)
    return true
  }
  if (e.status === 'RUNNING' && !e.manifestPending) return true

  if (e.status !== 'COMPLETED') {
    // Kept as a fixed reason from the frame's status alone: the site's error words may carry the provider's message.
    const { count } = await prisma.agentAsk.updateMany({ where: { id: ask.id, state: 'ASKED' }, data: { state: 'FAILED', failureReason: failureOfFrame(e) } })
    if (count === 1) agentAskChanged(ask.askingTaskId, ask.id)
    if (count === 1) await wake(ask.askingTaskId)
    return true
  }

  // Never across places: an answer from another place than the asking run's is not written, read or given.
  if (ask.place !== ask.askingPlace) {
    const { count } = await prisma.agentAsk.updateMany({ where: { id: ask.id, state: 'ASKED' }, data: { state: 'CANCELLED' } })
    if (count === 1) agentAskChanged(ask.askingTaskId, ask.id)
    if (count === 1) await wake(ask.askingTaskId)
    return true
  }

  const run = await siteRuntimeStore.getRun(siteId, e.runId).catch(() => null)
  const text = capText(run?.outputText?.trim() || NO_SUMMARY)
  const { message } = await appendMessage({
    conversationId: ask.conversationId, role: 'AGENT', kind: 'TEXT', agentId: ask.askedAgentId, body: { text },
    alsoFrom: [ask.askingPlace], onlyFrom: true,
  })
  await prisma.conversationMessage.update({ where: { id: message.id }, data: { runId: e.runId } })
  const { count } = await prisma.agentAsk.updateMany({ where: { id: ask.id, state: 'ASKED' }, data: { state: 'ANSWERED', answerMessageId: message.id } })
  if (count !== 1) return true
  agentAskChanged(ask.askingTaskId, ask.id)
  await wake(ask.askingTaskId)
  return true
}

export function registerAnswerRunListener(): void {
  onRunStatus('agent-conversation-answers', async (e, siteId) => {
    try {
      await applyAnswerFrame(e, siteId)
    } catch (err) {
      logger.error(`could not apply run ${e.runId} (${e.status}) to its ask`, err)
    }
  })
}
