/**
 * `ask_agent`: an agent's task run asks another agent, on behalf of the run's person (the unit's agent conversations
 * spec, security rules 2 and 3). Agents never move content between places: an agent asks only agents in its run's
 * own project, whatever else the run's person can access. The ask is refused unless:
 *
 * - it is a task's run, in a shared project, that is no answering run itself, and its person may work in it (not its
 *   Viewer, still a member, the project not closed);
 * - the asked agent works in that same project: another project named is refused without being looked up, in the
 *   same words as an agent not there, so the refusal says nothing of what exists elsewhere;
 * - the project's site holds an answering run read-only (site protocol 1.4);
 * - a working model serves the asked agent there, resolved as its answering run would be (answeringModel.ts);
 * - the task's agent conversation is under its cap, which is raised under a condition and never lowered, and kept
 *   on the one agent conversation per task, so neither side can reset it by starting another.
 *
 * The question is written in the agent conversation as the asking agent's, and the asked agent's standing worker in
 * the project is given it to answer, read-only. The asking run is told to end its turn: it is woken with the answer
 * (wake.ts).
 */
import { prisma } from 'wasp/server'
import type { Agent } from '@prisma/client'
import { agentAskFailureText } from '@agenthix/core'
import { ControlPlaneError, type CallerContext } from '../../server/controlplane/types'
import { personOfRun } from '../../server/controlplane/runOnBehalfOf'
import { runOfCapability } from '../../server/controlplane/capabilityRun'
import { personMayWorkInProject } from '../../projects/taskOnBehalfOf'
import { appendMessage } from '../store/messages'
import { createTaskComment } from '../../projects/taskStateService'
import { isAnsweringRun } from './answeringCapability'
import { answeringWorker, dispatchAnsweringRun } from './answeringWorker'
import { answeringSiteRefusal } from './answeringSite'
import { answeringModelServes, noModelRefusal } from './answeringModel'
import { failureOfStart } from './failures'
import { answerBrief } from './words'
import { AGENT_EXCHANGE_CAP } from './cap'
import { agentAskChanged } from './askEvents'
import { Logger } from '../../server/utils/logger'

const logger = new Logger('AgentConversations')

export { AGENT_EXCHANGE_CAP }
export const QUESTION_MAX_CHARS = 8000

export type AskAgentArgs = { agent: string; project?: string; question: string; runId?: string }

/** The run's own shared project, or null for a personal one: a person's own project asks no one. */
async function askingProject(projectId: string): Promise<{ id: string; key: string; name: string } | null> {
  return prisma.project.findFirst({ where: { id: projectId, personalOwnerId: null, personalSpace: false }, select: { id: true, key: true, name: true } })
}

/**
 * The refusal of an ask outside the run's project, for the run: what to do instead, and nothing of elsewhere. The
 * agent it named is said back only to the run, which wrote it.
 */
export function otherPlaceRefusal(projectName: string, agentNotHere?: string): string {
  const notHere = agentNotHere ? `, and "${agentNotHere}" is not one of them` : ''
  return `You can ask only agents in ${projectName}${notHere}. To use another project's knowledge, ask the person to ask in a conversation.`
}

/** The same refusal on the task, which everyone in the project reads: the asking agent and the project, nothing the run wrote. */
export function otherPlaceTaskLine(askingAgent: string, projectName: string): string {
  return `${askingAgent} can only ask agents in ${projectName}, so nobody was asked.`
}

/** A project named by the run is its own project only by its id, key or name; nothing else is looked up. */
function namesOwnProject(ref: string | undefined, own: { id: string; key: string; name: string }): boolean {
  const named = ref?.trim()
  return !named || named === own.id || named === own.key || named === own.name
}

async function askedAgent(projectId: string, ref: string): Promise<Agent | null> {
  const row = await prisma.projectAgent.findFirst({
    where: { projectId, agent: { OR: [{ id: ref }, { handle: ref }, { name: ref }] } },
    select: { agent: true },
  })
  return row?.agent ?? null
}

/** The task's agent conversation, made at its first ask with its person as its one member and admin. */
async function agentConversationOf(taskId: string, projectId: string, personId: string, askingAgent: { id: string; name: string }, taskKey: string): Promise<{ conversationId: string; personId: string }> {
  const found = await prisma.agentConversation.findUnique({ where: { askingTaskId: taskId }, select: { conversationId: true, personId: true } })
  if (found) return found
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`agent-conversation:${taskId}`}, 0))`
    const again = await tx.agentConversation.findUnique({ where: { askingTaskId: taskId }, select: { conversationId: true, personId: true } })
    if (again) return again
    const conversation = await tx.conversation.create({
      data: {
        home: 'PROJECT', projectId, openedById: personId, agentId: askingAgent.id, title: `${askingAgent.name} on ${taskKey}`,
        members: { create: { personId, role: 'ADMIN', addedById: personId } },
        agentConversation: { create: { askingTaskId: taskId, personId, askingAgentId: askingAgent.id } },
      },
      select: { id: true },
    })
    return { conversationId: conversation.id, personId }
  })
}

/**
 * Takes one exchange of the task's cap, or says the cap is met: a conditional raise, so two asks at the cap cannot
 * both pass. The counter is the task's, so deleting its agent conversation does not reset it.
 */
async function takeExchange(taskId: string): Promise<boolean> {
  await prisma.agentAskCounter.upsert({ where: { taskId }, create: { taskId, cap: AGENT_EXCHANGE_CAP }, update: {} })
  const raised = await prisma.$executeRaw`UPDATE "AgentAskCounter" SET exchanges = exchanges + 1 WHERE "taskId" = ${taskId} AND exchanges < cap`
  if (raised === 1) return true
  await prisma.agentAskCounter.updateMany({ where: { taskId, stoppedAt: null }, data: { stoppedAt: new Date() } })
  return false
}

export async function askAgentOp(ctx: CallerContext, args: AskAgentArgs) {
  if (ctx.kind !== 'run') throw new ControlPlaneError('forbidden', "ask_agent is an agent's run asking another agent")
  const { claims } = ctx
  if (isAnsweringRun(claims)) throw new ControlPlaneError('forbidden', 'A run answering another agent asks no one')
  if (!claims.taskId || !claims.projectId) throw new ControlPlaneError('forbidden', "Only a task's run in a project asks another agent")
  const question = (args.question ?? '').trim()
  if (!question) throw new ControlPlaneError('invalid', 'Say what you want to ask')
  if (question.length > QUESTION_MAX_CHARS) throw new ControlPlaneError('invalid', `A question is at most ${QUESTION_MAX_CHARS} characters`)
  if (!args.runId) throw new ControlPlaneError('invalid', 'ask_agent needs the run it is called from, which this site did not say')
  const run = await runOfCapability(claims, args.runId)
  if (!run) throw new ControlPlaneError('invalid', 'ask_agent was not called from this run')

  const personId = await personOfRun(claims)
  if (!personId) throw new ControlPlaneError('forbidden', 'This run is on behalf of no one, so it asks no one')
  const askingPlace = `project:${claims.projectId}`
  // The person may work in the asking run's own project: asking starts an answering run on their behalf.
  if (!(await personMayWorkInProject(claims.projectId, personId))) {
    throw new ControlPlaneError('forbidden', 'The person this run is for cannot work in its project, so nobody was asked. Carry on without asking.')
  }
  const project = await askingProject(claims.projectId)
  if (!project) throw new ControlPlaneError('forbidden', "Only a task's run in a shared project asks another agent")
  const askingAgent = await prisma.agent.findUniqueOrThrow({ where: { id: claims.agentId }, select: { id: true, name: true } })
  // Only the run's own project, whatever else its person can access: refused before anything is made, spent or sent.
  const inOwnProject = namesOwnProject(args.project, project)
  const agentRef = (args.agent ?? '').trim().slice(0, 200)
  const asked = inOwnProject && agentRef ? await askedAgent(project.id, agentRef) : null
  if (!asked) {
    await createTaskComment({ taskId: claims.taskId, authorType: 'AGENT', agentId: askingAgent.id, content: otherPlaceTaskLine(askingAgent.name, project.name) })
    throw new ControlPlaneError('forbidden', otherPlaceRefusal(project.name, inOwnProject ? agentRef || undefined : undefined))
  }
  if (asked.id === askingAgent.id) throw new ControlPlaneError('invalid', 'An agent does not ask itself')

  const task = await prisma.task.findUniqueOrThrow({ where: { id: claims.taskId }, select: { number: true, project: { select: { key: true } } } })
  const taskKey = `${task.project.key}-${task.number}`
  const agentConversation = await agentConversationOf(claims.taskId, claims.projectId, personId, askingAgent, taskKey)
  // One person's agent conversation: a run of the task for someone else asks nobody in it (decision recorded for the lead).
  if (agentConversation.personId !== personId) {
    throw new ControlPlaneError('forbidden', "This task's agent conversation is another person's, so this run asks no one. Carry on without asking.")
  }
  const { conversationId } = agentConversation
  // A site older than 1.4 would run the worker read-write with the network: refused before anything is sent or spent.
  const tooOld = await answeringSiteRefusal(project.id)
  if (tooOld) {
    await createTaskComment({ taskId: claims.taskId, authorType: 'AGENT', agentId: askingAgent.id, content: `Could not ask ${asked.name}: ${tooOld}` })
    throw new ControlPlaneError('unavailable', tooOld)
  }
  // An answer no model can give is refused up front: no exchange, no question, no ask.
  if (!(await answeringModelServes(project.id, asked.id))) {
    await createTaskComment({ taskId: claims.taskId, authorType: 'AGENT', agentId: askingAgent.id, content: `Could not ask ${asked.name}: ${noModelRefusal(asked.name, project.name)}` })
    throw new ControlPlaneError('unavailable', noModelRefusal(asked.name, project.name))
  }

  if (!(await takeExchange(claims.taskId))) {
    await createTaskComment({ taskId: claims.taskId, authorType: 'AGENT', agentId: askingAgent.id, content: `Stopped asking other agents: this task's agent conversation reached its limit of ${AGENT_EXCHANGE_CAP} exchanges.` })
    throw new ControlPlaneError('conflict', `This task's agent conversation has reached its limit of ${AGENT_EXCHANGE_CAP} exchanges, so nobody was asked. Carry on without asking.`)
  }

  const { message } = await appendMessage({
    conversationId, role: 'AGENT', kind: 'TEXT', agentId: askingAgent.id, body: { text: question }, alsoFrom: [askingPlace], onlyFrom: true,
  })
  await prisma.conversationMessage.update({ where: { id: message.id }, data: { runId: run.id } })
  const ask = await prisma.agentAsk.create({
    data: {
      conversationId, askingTaskId: claims.taskId, askingRunId: run.id, askingAgentId: askingAgent.id, askingStartedBy: claims.startedBy, personId,
      askedAgentId: asked.id, place: askingPlace, askingPlace, questionMessageId: message.id,
    },
  })
  agentAskChanged(claims.taskId, ask.id)

  try {
    const worker = await answeringWorker({ conversationId, projectId: project.id, agentId: asked.id }, asked, personId)
    // Before the dispatch: a frame for the run may arrive before its id is written back (answers.ts).
    await prisma.agentAsk.update({ where: { id: ask.id }, data: { answeringSessionId: worker.id } })
    const person = await prisma.user.findUnique({ where: { id: personId }, select: { displayName: true } })
    const { runId } = await dispatchAnsweringRun(worker, asked, personId, answerBrief({
      asker: askingAgent.name, taskKey, person: person?.displayName ?? 'a person', place: project.name, question,
    }))
    await prisma.agentAsk.updateMany({ where: { id: ask.id, answeringRunId: null }, data: { answeringRunId: runId } })
  } catch (err) {
    // The error's own words stay in the log: the run and the card are given only the fixed reason.
    logger.warn(`ask ${ask.id} could not start its answer: ${err instanceof Error ? err.message : String(err)}`)
    const reason = failureOfStart(err)
    await prisma.agentAsk.update({ where: { id: ask.id }, data: { state: 'FAILED', failureReason: reason, deliveredAt: new Date() } })
    agentAskChanged(claims.taskId, ask.id)
    throw new ControlPlaneError('unavailable', `${asked.name} could not be asked now: ${agentAskFailureText(reason, asked.name)} Carry on without the answer.`)
  }
  return {
    asked: true,
    text: `${asked.name} in ${project.name} has the question. End your turn now, without stating a result or moving the task: this run is woken with the answer when it is ready.`,
  }
}
