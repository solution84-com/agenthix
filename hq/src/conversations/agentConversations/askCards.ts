/**
 * The asks of a task's runs, as cards on the task (`getAgentAskCards`; the unit's agent conversations spec). Anyone
 * who may see the task reads them; a card carries no word of the question or the answer, names the asked agent's
 * project only for a viewer who can access it, and why an ask was not answered (core's fixed reasons) only for the
 * run's person, while they can.
 */
import { HttpError, prisma } from 'wasp/server'
import type { AgentAsk } from '@prisma/client'
import { agentAskFailureOf, agentAskFailureText, type AgentAskCard, type GetAgentAskCardsArgs } from '@agenthix/core'
import { projectStanding } from '../../projects/membership'
import { canAccessPlace } from '../members/placeAccess'
import { parsePlace } from '../sourcePlaces'
import { askCardLine } from './words'
import { askStateOf } from './askState'

type Ctx = { user?: { id: string } | null }

export type { AgentAskCard, GetAgentAskCardsArgs }

/** Why the ask was not answered, for its own person while they can access the asked place; null for anyone else. */
function failureFor(ask: AgentAsk, userId: string, place: string | null, asked: string): AgentAskCard['failure'] {
  if (ask.state !== 'FAILED' || ask.personId !== userId || place === null) return null
  const reason = agentAskFailureOf(ask.failureReason) ?? 'run_failed'
  return { reason, text: agentAskFailureText(reason, asked) }
}

export const getAgentAskCards = async (args: GetAgentAskCardsArgs, context: Ctx): Promise<AgentAskCard[]> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const taskId = args?.taskId
  const task = typeof taskId === 'string' && taskId ? await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true } }) : null
  if (!task || (await projectStanding(task.projectId, userId)) === 'none') throw new HttpError(404, 'Task not found')
  const asks = await prisma.agentAsk.findMany({ where: { askingTaskId: taskId }, orderBy: { createdAt: 'asc' } })
  const agentIds = [...new Set(asks.flatMap(a => [a.askingAgentId, a.askedAgentId]))]
  const [agents, people, memberOf] = await Promise.all([
    prisma.agent.findMany({ where: { id: { in: agentIds } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: [...new Set(asks.map(a => a.personId))] } }, select: { id: true, displayName: true } }),
    prisma.conversationMember.findMany({ where: { personId: userId, conversationId: { in: [...new Set(asks.map(a => a.conversationId))] } }, select: { conversationId: true } }),
  ])
  const agentName = new Map(agents.map(a => [a.id, a.name]))
  const personName = new Map(people.map(p => [p.id, p.displayName ?? 'Someone']))
  const inIt = new Set(memberOf.map(m => m.conversationId))
  const cards: AgentAskCard[] = []
  for (const ask of asks) {
    const parsed = parsePlace(ask.place)
    const place = parsed?.kind === 'project' && (await canAccessPlace(ask.place, userId))
      ? (await prisma.project.findUnique({ where: { id: parsed.id }, select: { name: true } }))?.name ?? null
      : null
    const askingAgent = agentName.get(ask.askingAgentId) ?? 'An agent'
    const askedAgent = agentName.get(ask.askedAgentId) ?? 'An agent'
    const person = personName.get(ask.personId) ?? 'Someone'
    const state = askStateOf(ask.state)
    cards.push({
      id: ask.id, state, askingAgent, askedAgent, person, place,
      line: askCardLine({ asker: askingAgent, asked: askedAgent, place, state }),
      failure: failureFor(ask, userId, place, askedAgent),
      conversationId: inIt.has(ask.conversationId) ? ask.conversationId : null,
      askedAt: ask.createdAt.toISOString(),
    })
  }
  return cards
}
