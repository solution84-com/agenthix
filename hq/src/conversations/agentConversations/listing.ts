/**
 * *My agent conversations* (the unit's agent conversations spec, *Where it is listed*): the agent conversations of a
 * project on behalf of the viewer, for the project's Conversations tab. A filter, not the access rule: each is still
 * opened through the reading rule, and the viewer is its member because it is on their behalf.
 *
 * `agentConversationIdsFor` is what the tab's `'all'` filter adds to the viewer's own conversations
 * (`getProjectConversations`); `getMyAgentConversations` is the same list with what the screen shows of each.
 */
import { HttpError, prisma } from 'wasp/server'
import type { AgentAskState } from '@agenthix/core'
import { projectStanding } from '../../projects/membership'
import { usernames } from '../../projects/onBehalfOfOperations'
import { viewerFilter } from '../members/reading'
import { AGENT_EXCHANGE_CAP } from './cap'
import { askStateOf } from './askState'

type Ctx = { user?: { id: string } | null }

export async function agentConversationIdsFor(projectId: string, userId: string): Promise<string[]> {
  const rows = await prisma.agentConversation.findMany({
    where: { personId: userId, conversation: { projectId, home: 'PROJECT', members: { some: { personId: userId } } } },
    select: { conversationId: true },
  })
  return rows.map(r => r.conversationId)
}

export type GetMyAgentConversationsArgs = { projectId: string }
export type MyAgentConversation = {
  conversationId: string
  title: string | null
  /** The task whose runs ask, as its key. */
  taskKey: string | null
  exchanges: number
  cap: number
  /** Stopped at the cap. */
  stopped: boolean
  lastMessageAt: string
  /** The newest ask in it: who asked whom, and how it stands. Null before the first. */
  ask: { state: AgentAskState; askingAgent: string; askedAgent: string } | null
  /**
   * Who wrote the last line of its main conversation that the viewer may read: never a part, and never the line's
   * words. Null when nobody has.
   */
  lastBy: { kind: 'agent'; name: string } | { kind: 'person'; personId: string; name: string; you: boolean } | null
}

/** The newest line of the main conversation this viewer may read, by its author only. */
async function lastLineBy(conversationId: string, userId: string): Promise<{ agentId: string | null; authorId: string | null; role: string } | null> {
  const filter = await viewerFilter(conversationId, userId)
  return prisma.conversationMessage.findFirst({
    where: { conversationId, channelId: null, withdrawn: false, kind: 'TEXT', role: { in: ['AGENT', 'PERSON'] }, ...filter.where() },
    orderBy: { createdAt: 'desc' },
    select: { role: true, authorId: true, agentId: true },
  })
}

export const getMyAgentConversations = async (args: GetMyAgentConversationsArgs, context: Ctx): Promise<MyAgentConversation[]> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const projectId = args?.projectId
  if (typeof projectId !== 'string' || !projectId || (await projectStanding(projectId, userId)) === 'none') throw new HttpError(404, 'Project not found')
  const rows = await prisma.agentConversation.findMany({
    where: { personId: userId, conversation: { projectId, home: 'PROJECT', members: { some: { personId: userId } } } },
    select: { conversationId: true, askingTaskId: true, conversation: { select: { title: true, lastMessageAt: true } } },
    orderBy: { conversation: { lastMessageAt: 'desc' } },
  })
  const tasks = await prisma.task.findMany({
    where: { id: { in: rows.map(r => r.askingTaskId) } },
    select: { id: true, number: true, project: { select: { key: true } }, agentAskCounter: { select: { exchanges: true, cap: true, stoppedAt: true } } },
  })
  const taskOf = new Map(tasks.map(t => [t.id, t]))
  const ids = rows.map(r => r.conversationId)
  const [asks, lasts] = await Promise.all([
    prisma.agentAsk.findMany({
      where: { conversationId: { in: ids } }, orderBy: { createdAt: 'desc' },
      select: { conversationId: true, state: true, askingAgentId: true, askedAgentId: true, createdAt: true },
    }),
    Promise.all(ids.map(id => lastLineBy(id, userId))),
  ])
  const newestAsk = new Map<string, (typeof asks)[number]>()
  for (const a of asks) if (!newestAsk.has(a.conversationId)) newestAsk.set(a.conversationId, a)
  const agentIds = new Set([...newestAsk.values()].flatMap(a => [a.askingAgentId, a.askedAgentId]))
  for (const l of lasts) if (l?.agentId) agentIds.add(l.agentId)
  const agents = new Map((await prisma.agent.findMany({ where: { id: { in: [...agentIds] } }, select: { id: true, name: true } })).map(a => [a.id, a.name]))
  const people = await usernames(lasts.flatMap(l => (l?.role === 'PERSON' && l.authorId ? [l.authorId] : [])))
  const agentName = (id: string) => agents.get(id) ?? 'A removed agent'
  return rows.map((r, i) => {
    const task = taskOf.get(r.askingTaskId)
    const counter = task?.agentAskCounter
    const ask = newestAsk.get(r.conversationId)
    const last = lasts[i]
    const lastBy: MyAgentConversation['lastBy'] = !last ? null
      : last.role === 'AGENT' && last.agentId ? { kind: 'agent', name: agentName(last.agentId) }
      : last.role === 'PERSON' && last.authorId ? { kind: 'person', personId: last.authorId, name: people.get(last.authorId) ?? 'Former member', you: last.authorId === userId }
      : null
    return {
      conversationId: r.conversationId, title: r.conversation.title, taskKey: task ? `${task.project.key}-${task.number}` : null,
      exchanges: counter?.exchanges ?? 0, cap: counter?.cap ?? AGENT_EXCHANGE_CAP, stopped: !!counter?.stoppedAt, lastMessageAt: r.conversation.lastMessageAt.toISOString(),
      ask: ask ? { state: askStateOf(ask.state), askingAgent: agentName(ask.askingAgentId), askedAgent: agentName(ask.askedAgentId) } : null,
      lastBy,
    }
  })
}
