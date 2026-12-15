/**
 * The line hq writes in the main conversation in place of an answer (the unit's collaboration spec, section 5,
 * *Accepted traces*; safeguards, section 7): who answered and in which place, and nothing of the answer. It is one of
 * the two signs a member who cannot read a place's channel has that the channel exists, so it is written only where
 * the design accepts that sign: **for a request the main conversation shows**. A person's own message in the main
 * conversation, taken by the turn that wrote the moved reply, or by the turn that started the work whose result went
 * to a channel.
 *
 * Anything else moved out of the main conversation leaves no line: a reply to cards (a report or a continuation), a
 * reply no person's message asked for, a result of work started by such a turn. Fewer traces, never more.
 *
 * The line carries the request's own source places, so it is hidden wherever the request is (a newcomer who cannot
 * read the request does not read that it was answered).
 */
import type { Prisma } from '@prisma/client'
import type { AppendMessageInput } from '../contract'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { parsePlace, unionPlaces, type Place, type PlaceValue } from '../sourcePlaces'
import { ANSWERED_IN_PROJECT } from './answeredIn'

type Tx = Prisma.TransactionClient

/** What the writer decided for the record (messages.ts `placeOf`): its channel, and whether the router moved it there. */
export type PlacedRecord = {
  channelId: string | null
  /** The router moved it out of the main conversation, into this place's channel. */
  moved: string | null
  operation: { turnId: string | null } | null
}

type Append = (tx: Tx, input: AppendMessageInput) => Promise<{ message: ConversationMessageView }>

/**
 * The main-conversation requests a turn took: a person's own words, written in the main conversation. Their source
 * places, united, or null when the turn took none.
 */
export async function mainRequestOf(tx: Pick<Tx, 'conversationMessage'>, conversationId: string, turnId: string): Promise<PlaceValue[] | null> {
  const rows = await tx.conversationMessage.findMany({
    where: { conversationId, turnId, role: 'PERSON', kind: 'TEXT', channelId: null },
    select: { sourcePlaces: true },
  })
  if (rows.length === 0) return null
  return unionPlaces([], rows.flatMap(r => r.sourcePlaces))
}

/** The turn whose request this record answers, when the line may be written for it; null when it may not. */
function answeringTurn(input: AppendMessageInput, placed: PlacedRecord): string | null {
  if (placed.channelId === null) return null
  if (placed.moved !== null && input.role === 'AGENT' && (input.kind === 'TEXT' || input.kind === 'FAILED')) return input.turnId ?? null
  if (input.kind === 'RESULT') return placed.operation?.turnId ?? null
  return null
}

/**
 * The line's body. A person is never named in stored text (adr-0100: a name must not outlive its person's erasure):
 * the private answer's line carries the person's id, and the screen names them. Agents and projects are named.
 */
async function lineBody(
  tx: Tx, place: Place & { kind: 'project' | 'person' }, agentId: string | null,
): Promise<{ text: string; answeredPrivatelyFor?: string; [ANSWERED_IN_PROJECT]?: string }> {
  const agent = agentId ? (await tx.agent.findUnique({ where: { id: agentId }, select: { name: true } }))?.name : null
  const who = agent ?? 'The agent'
  if (place.kind === 'person') return { text: `${who} answered privately.`, answeredPrivatelyFor: place.id }
  const project = await tx.project.findUnique({ where: { id: place.id }, select: { name: true } })
  const name = project?.name ?? 'another project'
  // The project as data too, kept out of every view and given back only to a viewer who can access it (answeredIn.ts).
  return { text: `${who} answered in ${name}. Only people who can access ${name} see it.`, [ANSWERED_IN_PROJECT]: place.id }
}

/** Writes the line for this record, when it is one the design accepts; null otherwise. */
export async function lineInPlaceIn(
  tx: Tx, input: AppendMessageInput, placed: PlacedRecord, conversationAgentId: string | null, append: Append,
): Promise<ConversationMessageView | null> {
  const turnId = answeringTurn(input, placed)
  if (!turnId || placed.channelId === null) return null
  const request = await mainRequestOf(tx, input.conversationId, turnId)
  if (request === null) return null
  const channel = await tx.conversationChannel.findUniqueOrThrow({ where: { id: placed.channelId }, select: { place: true } })
  const place = parsePlace(channel.place)
  // No channel is a project's tasks' (routing.ts), so no line stands for an answer there.
  if (!place || place.kind === 'tasks') return null
  const body = await lineBody(tx, { kind: place.kind, id: place.id }, input.agentId ?? conversationAgentId)
  // hq's own words, with nothing of the answer in them: labelled as the request it stands beside, and no more.
  const { message } = await append(tx, { conversationId: input.conversationId, role: 'PLATFORM', kind: 'NOTICE', body, alsoFrom: request, onlyFrom: true })
  return message
}
