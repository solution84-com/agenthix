/**
 * What a conversations-list row says of who is in it and where it worked (collaboration, *Screens*: the Conversations
 * tab and the chat's right nav), for the rows of `listedFor`, which holds only conversations the person is a member of:
 *
 * - **Who is in it**: everyone but the person, in the order they joined, the lead agent among them, as the header's
 *   second line names them (members/header.ts), the first few named and the rest counted. Any member reads the
 *   members, so a row says no more than the conversation's Members does.
 * - **Who said the last line**: named by the one way the server names a person; the line is already the newest one
 *   the person may read.
 * - **Where it worked**: the projects of the records the person may read now (`visibleSql`), so no place of a part
 *   they cannot read is named, and nothing counts work they cannot see.
 */
import { prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import type { ConversationHeaderMember } from '@agenthix/core'
import { ROW_MEMBERS_SHOWN, type InboxConversation } from '../../shared/conversations/inbox'
import { peopleByIds } from '../../server/identity/people'
import { othersInJoinOrder } from '../members/header'
import { accessiblePlacesOf, visibleSql } from '../members/reading'
import { parsePlace } from '../sourcePlaces'

type Lead = { id: string; leadId: string | null; createdAt: Date }

/** Each row's members other than the person, the first few named; conversations with no member rows get none. */
export async function rowMembersOf(rows: readonly Lead[], userId: string): Promise<Map<string, NonNullable<InboxConversation['members']>>> {
  const out = new Map<string, NonNullable<InboxConversation['members']>>()
  if (rows.length === 0) return out
  const members = await prisma.conversationMember.findMany({
    where: { conversationId: { in: rows.map(r => r.id) } }, select: { conversationId: true, personId: true, agentId: true, joinedAt: true },
  })
  const byConversation = new Map<string, typeof members>()
  for (const m of members) byConversation.set(m.conversationId, [...(byConversation.get(m.conversationId) ?? []), m])
  const listed = new Map<string, ReturnType<typeof othersInJoinOrder>>()
  for (const row of rows) {
    const own = byConversation.get(row.id)
    if (!own) continue
    const joined = own.map(m => ({ kind: (m.personId ? 'person' : 'agent') as 'person' | 'agent', id: (m.personId ?? m.agentId)!, joinedAt: m.joinedAt }))
    listed.set(row.id, othersInJoinOrder(joined, row.leadId ? { id: row.leadId, startedAt: row.createdAt } : null, userId))
  }
  const shown = [...listed.values()].flatMap(others => others.slice(0, ROW_MEMBERS_SHOWN))
  const [people, agents] = await Promise.all([
    peopleByIds(shown.filter(o => o.kind === 'person').map(o => o.id)),
    prisma.agent.findMany({ where: { id: { in: shown.filter(o => o.kind === 'agent').map(o => o.id) } }, select: { id: true, name: true, avatarUrl: true } }),
  ])
  const agentById = new Map(agents.map(a => [a.id, a]))
  for (const [id, others] of listed) {
    const named = others.slice(0, ROW_MEMBERS_SHOWN).flatMap((o): ConversationHeaderMember[] => {
      if (o.kind === 'person') {
        const p = people.get(o.id)!
        return [{ kind: 'person', id: o.id, name: p.name, avatarUrl: p.avatarUrl }]
      }
      const a = agentById.get(o.id)
      return a ? [{ kind: 'agent', id: o.id, name: a.name, avatarUrl: a.avatarUrl }] : []
    })
    out.set(id, { others: named, more: Math.max(0, others.length - ROW_MEMBERS_SHOWN) })
  }
  return out
}

/** Who said each last line: a person as everywhere else, or the agent; null when it cannot be told. */
export async function lastLineWho(
  lines: ReadonlyArray<{ conversationId: string; authorId: string | null; agentId: string | null; role: string }>,
  leadOf: ReadonlyMap<string, string | null>,
): Promise<Map<string, { kind: 'person' | 'agent'; id: string; name: string } | null>> {
  const agentIdOf = (l: (typeof lines)[number]) => l.agentId ?? leadOf.get(l.conversationId) ?? null
  const [people, agents] = await Promise.all([
    peopleByIds(lines.flatMap(l => (l.role === 'PERSON' && l.authorId ? [l.authorId] : []))),
    prisma.agent.findMany({ where: { id: { in: lines.flatMap(l => (l.role === 'AGENT' && agentIdOf(l) ? [agentIdOf(l)!] : [])) } }, select: { id: true, name: true } }),
  ])
  const agentName = new Map(agents.map(a => [a.id, a.name]))
  const out = new Map<string, { kind: 'person' | 'agent'; id: string; name: string } | null>()
  for (const l of lines) {
    if (l.role === 'PERSON' && l.authorId) out.set(l.conversationId, { kind: 'person', id: l.authorId, name: people.get(l.authorId)!.name })
    else if (l.role === 'AGENT' && agentIdOf(l) && agentName.has(agentIdOf(l)!)) out.set(l.conversationId, { kind: 'agent', id: agentIdOf(l)!, name: agentName.get(agentIdOf(l)!)! })
    else out.set(l.conversationId, null)
  }
  return out
}

/** The projects each conversation worked in, from the records this person may read now; one read for every row. */
export async function workedInOf(ids: readonly string[], userId: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  if (ids.length === 0) return out
  const inIds = Prisma.join([...ids])
  const [[m, o, s, a], accessible] = await Promise.all([Promise.all(['m', 'o', 's', 'a'].map(alias => visibleSql(alias, userId))), accessiblePlacesOf(userId)])
  const rows = await prisma.$queryRaw<{ conversationId: string; place: string }[]>`
    SELECT DISTINCT x."conversationId", x.place FROM (
      SELECT m."conversationId", unnest(m."sourcePlaces") AS place FROM "ConversationMessage" m
        WHERE m."conversationId" IN (${inIds}) AND cardinality(m."sourcePlaces") > 0 ${m}
      UNION ALL SELECT o."conversationId", unnest(o."sourcePlaces") FROM "Operation" o
        WHERE o."conversationId" IN (${inIds}) AND cardinality(o."sourcePlaces") > 0 ${o}
      UNION ALL SELECT s."conversationId", unnest(s."sourcePlaces") FROM "ConversationSegment" s
        WHERE s."conversationId" IN (${inIds}) AND cardinality(s."sourcePlaces") > 0 ${s}
      UNION ALL SELECT a."conversationId", unnest(a."sourcePlaces") FROM "ConversationArtefact" a
        WHERE a."conversationId" IN (${inIds}) AND a."deletedAt" IS NULL AND cardinality(a."sourcePlaces") > 0 ${a}
      UNION ALL SELECT t."conversationId", t."sourcePlace" FROM "ConversationAttachment" t
        WHERE t."conversationId" IN (${inIds}) AND t."deletedAt" IS NULL AND t."sourcePlace" = ANY(${accessible}::text[])
    ) x WHERE x.place LIKE 'project:%'`
  for (const r of rows) {
    const project = parsePlace(r.place)
    if (project?.kind === 'project') out.set(r.conversationId, [...(out.get(r.conversationId) ?? []), project.id].sort())
  }
  return out
}
