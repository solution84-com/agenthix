/**
 * What a conversation's header needs, as one read (the unit's collaboration members spec, *The header*): its title,
 * its home, the members other than the viewer in the order they joined (people and agents: the second line and the
 * conversation's picture are made from them), whether it is a conversation of people only, and what ⋯ counts, each
 * count only what the viewer may see (safeguards, section 5).
 *
 * The conversation's lead agent (`Conversation.agentId`) is a member though it has no member row of its own (a
 * conversation started with an agent writes only its opener's row): it is listed as joining when the conversation
 * was started. A task's conversation derives its people from its project: only its agent is listed.
 */
import { HttpError, prisma } from 'wasp/server'
import type { ConversationHeaderMember, ConversationHeaderView, GetConversationHeaderArgs } from '@agenthix/core'
import { peopleByIds } from '../../server/identity/people'
import { requireConversationReader } from '../readingRule'
import { getConversationArtefacts } from '../../artefacts/operations'
import { conversationAttachmentsWith } from '../attachments/reading'
import { linkDeps } from '../attachments/operations'
import { homeViewOf } from './homeView'
import { isPeopleOnly } from './leadTurns'
import { isAgentConversation } from './homeChange'

type Ctx = { user?: { id: string } | null }

type Joined = { kind: 'person' | 'agent'; id: string; joinedAt: Date }

/** Everyone in it but the viewer, by when they joined; the lead first among those who joined at the start. */
export function othersInJoinOrder(rows: readonly Joined[], lead: { id: string; startedAt: Date } | null, viewerId: string): Joined[] {
  const all = [...rows]
  if (lead && !rows.some(r => r.kind === 'agent' && r.id === lead.id)) all.push({ kind: 'agent', id: lead.id, joinedAt: lead.startedAt })
  return all
    .filter(r => !(r.kind === 'person' && r.id === viewerId))
    .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime() || (a.kind === b.kind ? 0 : a.kind === 'person' ? 1 : -1))
}

async function counted(conversationId: string, context: Ctx, userId: string): Promise<ConversationHeaderView['counts']> {
  const [artefacts, files] = await Promise.all([
    getConversationArtefacts({ conversationId }, context).then(a => a.artefacts.length),
    conversationAttachmentsWith({ conversationId }, userId, linkDeps).then(f => f.length),
  ])
  return { artefacts, photosAndFiles: files }
}

export const getConversationHeader = async (args: GetConversationHeaderArgs, context: Ctx): Promise<ConversationHeaderView> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const ref = await requireConversationReader(args?.conversationId, userId)
  const row = await prisma.conversation.findUniqueOrThrow({
    where: { id: ref.id },
    select: {
      title: true, status: true, createdAt: true, agentsAnswerOnlyWhenMentioned: true,
      members: { select: { personId: true, agentId: true, role: true, joinedAt: true } },
    },
  })
  // A task's thread names its task's agent now, as the reading rule fills it in.
  const leadId = ref.agentId
  const rows: Joined[] = row.members.map(m => ({ kind: m.personId ? 'person' : 'agent', id: (m.personId ?? m.agentId)!, joinedAt: m.joinedAt }))
  const others = othersInJoinOrder(rows, leadId ? { id: leadId, startedAt: row.createdAt } : null, userId)
  const [people, agents] = await Promise.all([
    peopleByIds(others.filter(o => o.kind === 'person').map(o => o.id)),
    prisma.agent.findMany({ where: { id: { in: others.filter(o => o.kind === 'agent').map(o => o.id) } }, select: { id: true, name: true, avatarUrl: true } }),
  ])
  const agentById = new Map(agents.map(a => [a.id, a]))
  const named: ConversationHeaderMember[] = others.flatMap((o): ConversationHeaderMember[] => {
    if (o.kind === 'person') {
      const p = people.get(o.id)!
      return [{ kind: 'person', id: o.id, name: p.name, avatarUrl: p.avatarUrl }]
    }
    const a = agentById.get(o.id)
    return a ? [{ kind: 'agent', id: o.id, name: a.name, avatarUrl: a.avatarUrl }] : []
  })
  const mine = row.members.find(m => m.personId === userId)
  const role = mine?.role ?? 'MEMBER'
  return {
    title: row.title,
    home: await homeViewOf(ref, userId),
    others: named,
    peopleOnly: isPeopleOnly({ home: ref.home, agentId: leadId }) && !row.members.some(m => m.agentId !== null),
    role,
    mayChangeHome: ref.home !== 'TASK' && row.status !== 'CLOSED' && role === 'ADMIN' && mine !== undefined && !(await isAgentConversation(ref.id)),
    counts: await counted(ref.id, context, userId),
    agentsAnswerOnlyWhenMentioned: row.agentsAnswerOnlyWhenMentioned,
  }
}
