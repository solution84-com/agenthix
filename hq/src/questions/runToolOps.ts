/**
 * An Agenthix agent asks a person during a run of a task, about that task (Home and Questions spec, Q14). The task is the run's own, by
 * its signed capability, and is never named by the call. The run then ends, and the task waits (askedInRun.ts).
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { isAnsweringRun } from '../conversations/agentConversations/answeringCapability'
import { seesTasks } from '../projects/taskAccess'
import { requireProjectEntitlement } from '../server/controlplane/authorize'
import { runOfCapability } from '../server/controlplane/capabilityRun'
import { personOfRun } from '../server/controlplane/runOnBehalfOf'
import { ControlPlaneError, type RunCaller } from '../server/controlplane/types'
import { wordsAbout } from '../workingWithYou/store'
import { QUESTION_SELECT } from './access'
import { answersToGive, markGiven } from './askedInRun'
import { raiseQuestionNotice } from './notice'
import { personIn } from './personIn'
import { parseQuestion, type AskArgs } from './questionArgs'

/** Open questions a task's runs may have at once: a run that asks more than this is not getting on with it. */
export const OPEN_MAX = 5

export type RunAskArgs = Omit<AskArgs, 'projectId' | 'taskId' | 'askedAt'> & { runId?: string }

function taskOfRun(ctx: RunCaller, tool: string): { taskId: string; projectId: string; agentId: string } {
  const { claims } = ctx
  if (isAnsweringRun(claims)) throw new ControlPlaneError('forbidden', `${tool}: a run answering another agent asks no one`)
  if (!claims.taskId || !claims.projectId) throw new ControlPlaneError('forbidden', `${tool} is for a run of a task. In a conversation, ask in your reply. Nothing was asked.`)
  return { taskId: claims.taskId, projectId: claims.projectId, agentId: claims.agentId }
}

export async function askInRun(ctx: RunCaller, args: RunAskArgs) {
  const { taskId, projectId, agentId } = taskOfRun(ctx, 'ask_question')
  const { question, why, options, several, recommended, estimateMinutes, neededBy, holdsUpWork = true, heldUpMinutes } = args
  const parsed = parseQuestion({ question, why, options, several, recommended, estimateMinutes, neededBy, holdsUpWork, heldUpMinutes })
  if ('refusal' in parsed) throw new ControlPlaneError('invalid', `${parsed.refusal}. Nothing was asked.`)
  await requireProjectEntitlement(ctx, projectId, 'ask_question', 'work')
  if (!args.runId || !(await runOfCapability(ctx.claims, args.runId))) throw new ControlPlaneError('invalid', 'ask_question was not called from this run. Nothing was asked.')
  if ((await prisma.question.count({ where: { taskId, askedByAgentId: { not: null }, state: 'OPEN' } })) >= OPEN_MAX) {
    throw new ControlPlaneError('conflict', `This task already has ${OPEN_MAX} questions waiting for an answer. Nothing was asked. End your turn: the answers come to its next run.`)
  }
  const forUserId = args.forPerson ? await personIn(projectId, args.forPerson) : await personOfRun(ctx.claims)
  if (!forUserId || !(await seesTasks(projectId, forUserId))) throw new ControlPlaneError('forbidden', 'The person this run is for can’t see this project. Name someone who can with forPerson. Nothing was asked.')
  const agent = await prisma.agent.findUniqueOrThrow({ where: { id: agentId }, select: { name: true } })
  const { options: choices, ...rest } = parsed
  const row = await prisma.question.create({
    data: { ...rest, options: choices as unknown as Prisma.InputJsonValue, projectId, taskId, forUserId, askedByAgentId: agentId, viaConnection: agent.name },
    select: QUESTION_SELECT,
  })
  await raiseQuestionNotice(row)
  return {
    id: row.id, holdsUpWork: row.holdsUpWork,
    next: row.holdsUpWork
      ? 'End your turn now, saying in your last message what you did and what waits for the answer. Don’t state a result or move the task: a new run carries on with the answer.'
      : 'Carry on without it. The task’s next run is given the answer.',
    workingWithThem: await wordsAbout(forUserId),
  }
}

export async function readAnswersInRun(ctx: RunCaller) {
  const { taskId, projectId } = taskOfRun(ctx, 'read_answers')
  await requireProjectEntitlement(ctx, projectId, 'read_answers', 'read')
  const given = await answersToGive(taskId)
  await markGiven(given.map(g => g.id))
  return {
    answers: given.map(({ id: _id, holdsUpWork: _holds, ...rest }) => rest),
    stillWaits: (await prisma.question.count({ where: { taskId, askedByAgentId: { not: null }, state: 'OPEN', holdsUpWork: true } })) > 0,
  }
}
