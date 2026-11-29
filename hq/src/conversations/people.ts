/**
 * The people of a conversation (the overview's rules for several people, 7): everyone who has spoken in it, first
 * spoken first, so the screen can name each message's author once more than one has; and, apart, everyone hq's own
 * lines and the work bar name by id among what the viewer is shown, so each is named as everywhere else (an erased
 * person reads "Former member").
 */
import { prisma } from 'wasp/server'
import { peopleByIds } from '../server/identity/people'
import { OUTSTANDING_OPERATION_STATES, type ConversationPersonView } from '../shared/conversations/protocol'
import { speakersOf } from './taskThread/recipients'
import type { ViewerFilter } from './members/reading'
import { openJson } from './sealing'

async function views(ids: readonly string[]): Promise<ConversationPersonView[]> {
  const people = await peopleByIds(ids)
  return ids.map(id => {
    const person = people.get(id)!
    return { id, name: person.name, avatarUrl: person.avatarUrl }
  })
}

export async function peopleOf(conversationId: string, shown?: ViewerFilter): Promise<ConversationPersonView[]> {
  return views(await speakersOf(conversationId, shown))
}

const idOf = (v: unknown): string[] => (typeof v === 'string' && v !== '' ? [v] : [])
const part = (body: Record<string, unknown>, key: string): Record<string, unknown> =>
  body[key] && typeof body[key] === 'object' ? (body[key] as Record<string, unknown>) : {}

/** The people a NOTICE of hq's names by id: who acted on a run, whom an answer was private for, who asked on a way-in card, a membership line's people. */
export function idsNamedBy(body: unknown): string[] {
  if (!body || typeof body !== 'object') return []
  const b = body as Record<string, unknown>
  const membership = part(b, 'membership')
  return [
    ...idOf(part(b, 'runAct').byUserId),
    ...idOf(b.answeredPrivatelyFor),
    ...idOf(part(b, 'wayIn').askerId),
    ...idOf(membership.byUserId), ...idOf(membership.personId), ...idOf(membership.toPersonId),
  ]
}

/**
 * Everyone named by id in what this viewer is shown: the NOTICEs they may read (each opened, since bodies are sealed;
 * one read of the conversation's NOTICEs, no more) and whom their outstanding work is for. Never anyone named only in
 * a record hidden from them.
 */
export async function namedIn(conversationId: string, shown: ViewerFilter): Promise<ConversationPersonView[]> {
  const [notices, work] = await Promise.all([
    prisma.conversationMessage.findMany({
      where: { conversationId, role: 'PLATFORM', kind: 'NOTICE', ...shown.where() },
      select: { body: true, sourcePlaces: true, channelId: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.operation.findMany({
      where: { conversationId, state: { in: [...OUTSTANDING_OPERATION_STATES] }, ...shown.where() },
      select: { authorisedById: true, sourcePlaces: true, channelId: true },
      orderBy: { createdAt: 'asc' },
    }),
  ])
  const ids = new Set<string>()
  for (const row of notices) {
    if (!shown.sees(row)) continue
    let body: unknown
    try { body = openJson(row.body) } catch { continue }
    for (const id of idsNamedBy(body)) ids.add(id)
  }
  for (const row of work) if (shown.sees(row)) ids.add(row.authorisedById)
  return views([...ids])
}
