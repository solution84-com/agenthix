/**
 * A conversation's messages, in order (conversational experience spec, Data model). The only code that writes
 * or reads `ConversationMessage`: a body is sealed on the way in and opened only on the way out, so nothing
 * else ever sees the stored ciphertext or writes a body in the clear.
 *
 * Order is the conversation's own counter, `Conversation.lastSeq`. Each append takes the conversation's row
 * lock first, then checks the client's id, then raises the counter and inserts, all in one transaction — so
 * messages admitted at the same moment get distinct seqs with no gaps (a failed insert rolls the counter back
 * with it), and a message sent twice is stored once. A channel's messages are counted on the channel's own counter,
 * so each part of a conversation is numbered on its own (adr-0206).
 *
 * Every message is labelled here with its source places (sourcePlaces.ts) and put in its part (routing.ts), from
 * what hq knows and never from what an agent or a client says: `placeOf` below is the whole of that decision.
 */
import { HttpError, prisma } from 'wasp/server'
import { Prisma, type ConversationMessage } from '@prisma/client'
import type { AppendMessage, AppendMessageInput, ReadMessages, UpdateMessage } from '../contract'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { openJson, sealJson } from '../sealing'
import { pickedSkillOf, type PickedSkill } from '@agenthix/core'
import { homePlace, unionPlaces, type HomeFacts, type PlaceValue } from '../sourcePlaces'
import { lineInPlaceIn } from './lineInPlace'
import { mayCarryAnsweredIn, storedAnsweredIn, withoutAnsweredIn } from './answeredIn'
import { partOfTurn, routeIn } from './routing'
import type { ViewerFilter } from '../members/reading'
import type { PartFilter } from '../members/parts'

/**
 * A message's own copy of the comments it carried is never part of a view: chips are read through `getMessageComments`,
 * which filters again for each reader (adr-0205).
 */
function viewBody(sealed: string): unknown {
  const body = withoutAnsweredIn(openJson<Record<string, unknown>>(sealed))
  if (body && typeof body === 'object' && 'commentCopies' in body) {
    const { commentCopies: _kept, ...rest } = body
    return rest
  }
  return body
}

/** The project a line in place of an answer names (answeredIn.ts), for a read that knows its viewer; null otherwise. */
export function answeredInOf(row: Pick<ConversationMessage, 'role' | 'kind' | 'body'>): string | null {
  return mayCarryAnsweredIn(row) ? storedAnsweredIn(openJson<unknown>(row.body)) : null
}

export function toMessageView(row: ConversationMessage): ConversationMessageView {
  return {
    id: row.id,
    seq: row.seq,
    // Only a channel's message names one.
    ...(row.channelId !== null && row.channelId !== undefined && { channelId: row.channelId }),
    clientMessageId: row.clientMessageId,
    role: row.role,
    authorId: row.authorId,
    agentId: row.agentId,
    kind: row.kind,
    body: viewBody(row.body),
    spoken: row.spoken,
    interrupted: row.interrupted,
    withdrawn: row.withdrawn,
    encouragement: row.encouragement,
    operationId: row.operationId,
    turnId: row.turnId,
    queueState: row.queueState,
    createdAt: row.createdAt.toISOString(),
    // Only an agent conversation's messages name the run that wrote them.
    ...(row.runId && { runId: row.runId }),
  } as ConversationMessageView
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
}

/** The channel's next number, under the conversation's row lock the caller holds; a channel of another conversation is none. */
async function nextInChannel(tx: Prisma.TransactionClient, conversationId: string, channelId: string): Promise<number> {
  const raised = await tx.conversationChannel.updateMany({ where: { id: channelId, conversationId }, data: { lastSeq: { increment: 1 } } })
  if (raised.count === 0) throw new HttpError(404, 'Channel not found')
  return (await tx.conversationChannel.findUniqueOrThrow({ where: { id: channelId }, select: { lastSeq: true } })).lastSeq
}

/** What the record is written with, once hq has decided it: its part, and its label. */
interface Placed {
  channelId: string | null
  sourcePlaces: PlaceValue[]
  /** The router moved it out of the main conversation, into this place's channel. */
  moved: string | null
  /** The operation it is a card of. */
  operation: { turnId: string | null; channelId: string | null } | null
}

/**
 * The record's part and label (adr-0206), from what hq knows and never from an agent or a client.
 *
 * - **Label.** A card of an operation carries the operation's places; anything else its part's place: its channel's,
 *   or in the main conversation the home. Outside a task's conversation, a record of the main conversation whose
 *   writer says its `alsoFrom` is all it came from (`onlyFrom`: a reply's context and what its tools read) carries
 *   exactly that, and a person's own words carry nothing: they are the person's, whatever they mention
 *   (collaboration, section 4). A writer that states nothing keeps the home, as before.
 * - **Part.** The writer's channel when it names one; a card's operation's channel; the channel of the turn that
 *   wrote it, when that turn answers in one; otherwise where the one rule puts
 *   the label (routing.ts): the main conversation, or the channel of a place not everyone can access.
 *
 * A card whose operation is not this conversation's, or is gone (deleted with its place), is refused rather than
 * written under another label: a record never becomes readable by losing its place.
 */
async function placeOf(tx: Prisma.TransactionClient, input: AppendMessageInput, home: HomeFacts): Promise<Placed> {
  const operation = input.operationId
    ? await tx.operation.findFirst({ where: { id: input.operationId, conversationId: input.conversationId }, select: { sourcePlaces: true, turnId: true, channelId: true } })
    : null
  if (input.operationId && !operation) throw new HttpError(404, 'The work this is about no longer exists')
  let channelId = input.channelId ?? operation?.channelId ?? null
  const channel = channelId === null ? null : await tx.conversationChannel.findFirst({ where: { id: channelId, conversationId: input.conversationId }, select: { place: true } })
  if (channelId !== null && !channel) throw new HttpError(404, 'Channel not found')
  /** Written in a channel: its place joins what the record carries (an operation's card keeps its operation's places). */
  const placeIn = (id: string, place: string): Placed => ({
    channelId: id, moved: null, operation,
    sourcePlaces: unionPlaces(operation && operation.sourcePlaces.length > 0 ? operation.sourcePlaces : [place], input.alsoFrom),
  })
  const cut = home.home !== 'TASK'
  // Whatever a channel's turn writes, through any writer (an action line, a notice), stays in that turn's channel.
  if (cut && channelId === null && input.turnId && input.role !== 'PERSON') {
    const own = await partOfTurn(tx, input.conversationId, input.turnId)
    const place = own ? (await tx.conversationChannel.findFirst({ where: { id: own, conversationId: input.conversationId }, select: { place: true } }))?.place : null
    if (own && place) return placeIn(own, place)
  }
  const stated = input.role === 'PERSON' || input.onlyFrom === true
  const partPlace = channel?.place ?? (cut && stated ? null : homePlace(home))
  const sourcePlaces = unionPlaces(operation && operation.sourcePlaces.length > 0 ? operation.sourcePlaces : partPlace ? [partPlace] : [], input.alsoFrom)
  const routed = cut && channelId === null ? await routeIn(tx, input.conversationId, sourcePlaces) : null
  if (routed) channelId = routed.channelId
  return { channelId, sourcePlaces, moved: routed?.place ?? null, operation }
}

/** `appendMessage` inside a transaction the caller already holds — starting a conversation writes its row and first message together. */
export async function appendMessageIn(
  tx: Prisma.TransactionClient,
  input: AppendMessageInput,
): Promise<{ message: ConversationMessageView; duplicate: boolean; line?: ConversationMessageView }> {
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Conversation" WHERE id = ${input.conversationId} FOR UPDATE`
  if (locked.length === 0) throw new HttpError(404, 'Conversation not found')

  const clientMessageId = input.clientMessageId ?? null
  if (clientMessageId !== null) {
    const stored = await tx.conversationMessage.findUnique({
      where: { conversationId_clientMessageId: { conversationId: input.conversationId, clientMessageId } },
    })
    if (stored) return { message: toMessageView(stored), duplicate: true }
  }

  const now = new Date()
  const home = await tx.conversation.findUniqueOrThrow({
    where: { id: input.conversationId }, select: { home: true, projectId: true, openedById: true, agentId: true },
  })
  const placed = await placeOf(tx, input, home)
  const { lastSeq } = await tx.conversation.update({
    where: { id: input.conversationId },
    // Only a message of the main conversation moves the conversation in its members' lists: one in a channel would
    // tell a member who cannot read that channel that something was written there.
    data: placed.channelId === null ? { lastMessageAt: now, lastSeq: { increment: 1 } } : {},
    select: { lastSeq: true },
  })
  const seq = placed.channelId === null ? lastSeq : await nextInChannel(tx, input.conversationId, placed.channelId)
  // A person writing in an archived conversation opens it again (a completion does the same, in the mailbox).
  if (input.role === 'PERSON') {
    await tx.conversation.updateMany({ where: { id: input.conversationId, status: 'ARCHIVED' }, data: { status: 'ACTIVE', archivedAt: null } })
  }
  const row = await tx.conversationMessage.create({
    data: {
      conversationId: input.conversationId,
      seq,
      channelId: placed.channelId,
      sourcePlaces: placed.sourcePlaces,
      clientMessageId,
      role: input.role,
      kind: input.kind,
      body: sealJson(input.body),
      authorId: input.authorId ?? null,
      agentId: input.agentId ?? null,
      operationId: input.operationId ?? null,
      turnId: input.turnId ?? null,
      queueState: input.queueState ?? null,
      spoken: input.spoken ?? false,
      encouragement: input.encouragement ?? false,
      createdAt: now,
    },
  })
  const line = await lineInPlaceIn(tx, input, placed, home.agentId, appendMessageIn)
  return { message: toMessageView(row), duplicate: false, ...(line && { line }) }
}

export const appendMessage: AppendMessage = async (input) => {
  try {
    return await prisma.$transaction((tx) => appendMessageIn(tx, input))
  } catch (err) {
    // The row lock makes this unreachable for one conversation; kept so a duplicate can never surface as a 500.
    if (!isUniqueViolation(err) || !input.clientMessageId) throw err
    const stored = await prisma.conversationMessage.findUnique({
      where: { conversationId_clientMessageId: { conversationId: input.conversationId, clientMessageId: input.clientMessageId } },
    })
    if (!stored) throw err
    return { message: toMessageView(stored), duplicate: true }
  }
}

/** Newest first: up to `limit` messages before `beforeSeq`, or the latest when it is absent. */
export const readMessages: ReadMessages = async (conversationId, page, shown) => {
  if (shown) return readMessagesShown(conversationId, page, shown)
  const rows = await prisma.conversationMessage.findMany({
    where: { conversationId, ...(page.beforeSeq !== undefined ? { seq: { lt: page.beforeSeq } } : {}) },
    orderBy: { seq: 'desc' },
    take: page.limit,
  })
  return rows.map(toMessageView)
}

/**
 * The same page for one viewer (the one rule, members/reading.ts): only messages they may see. The query is narrowed
 * to them, and each row is still decided by `sees`, so a message written under a place the filter did not know is
 * left out; the page is filled from further back when that happens.
 */
async function readMessagesShown(conversationId: string, page: { beforeSeq?: number; limit: number }, shown: ViewerFilter): Promise<ConversationMessageView[]> {
  const out: ConversationMessage[] = []
  let before = page.beforeSeq
  for (;;) {
    const rows = await prisma.conversationMessage.findMany({
      where: { conversationId, ...(before !== undefined ? { seq: { lt: before } } : {}), ...shown.where() },
      orderBy: { seq: 'desc' },
      take: page.limit,
    })
    out.push(...rows.filter(row => shown.sees(row)))
    if (rows.length < page.limit || out.length >= page.limit) break
    before = rows[rows.length - 1]!.seq
  }
  return out.slice(0, page.limit).map(toMessageView)
}

/**
 * What an agent answering in one part may be given of the record (members/parts.ts), oldest first: the main
 * conversation's messages every reader of the part may read, and, for a channel's part, that channel's own. Each part
 * is numbered on its own, so the two are returned apart; a caller that reads them as one orders them by time.
 */
export async function readPartMessages(conversationId: string, part: PartFilter): Promise<{ main: ConversationMessageView[]; own: ConversationMessageView[] }> {
  const rows = await prisma.conversationMessage.findMany({
    where: { conversationId, ...(part.all ? {} : { OR: [{ channelId: null }, ...(part.channelId ? [{ channelId: part.channelId }] : [])] }) },
    orderBy: [{ seq: 'asc' }, { createdAt: 'asc' }],
  })
  const seen = rows.filter(row => part.sees(row))
  // With no filter there is one part and one numbering: everything is the main conversation's, as before.
  const isOwn = (row: ConversationMessage) => !part.all && row.channelId !== null
  return { main: seen.filter(row => !isOwn(row)).map(toMessageView), own: seen.filter(isOwn).map(toMessageView) }
}

export const updateMessage: UpdateMessage = async (messageId, patch) => {
  const row = await prisma.conversationMessage.update({
    where: { id: messageId },
    data: {
      ...(patch.queueState !== undefined && { queueState: patch.queueState }),
      ...(patch.turnId !== undefined && { turnId: patch.turnId }),
      ...(patch.interrupted !== undefined && { interrupted: patch.interrupted }),
      ...(patch.withdrawn !== undefined && { withdrawn: patch.withdrawn }),
    },
  })
  return toMessageView(row)
}

/** A person's message whose pictures a turn's model was not given, marked with that model's name once; null when it was already. */
export async function markUnseenBy(messageId: string, model: string): Promise<ConversationMessageView | null> {
  const row = await prisma.conversationMessage.findUnique({ where: { id: messageId } })
  if (!row || row.role !== 'PERSON' || row.kind !== 'TEXT') return null
  const body = openJson<Record<string, unknown>>(row.body)
  if (body.unseenBy) return null
  const updated = await prisma.conversationMessage.update({ where: { id: messageId }, data: { body: sealJson({ ...body, unseenBy: model }) } })
  return toMessageView(updated)
}

/**
 * A reply the person spoke over after it was written (voice): cut to what they heard, and marked interrupted;
 * `withdrawn` when their words joined the message it answered instead.
 */
export async function keepHeardText(messageId: string, text: string, withdrawn = false): Promise<ConversationMessageView> {
  const row = await prisma.conversationMessage.update({
    where: { id: messageId }, data: { body: sealJson({ text }), interrupted: true, ...(withdrawn && { withdrawn }) },
  })
  return toMessageView(row)
}

export interface JoinedWords {
  /** The message the words joined, now spoken and waiting to be answered again. */
  message: ConversationMessageView
  /** The other messages of theirs the cancelled reply had taken, given back to be answered with it. */
  returned: ConversationMessageView[]
  /** The turn holding the conversation now, if any. */
  busyWith: string | null
}

/**
 * The person spoke again before any of a reply was heard (voice): their words join the last message of theirs the
 * reply answers, marked spoken, and every message it took is given back untaken, so the whole is answered again
 * — waiting while a turn still holds the conversation. Null when that reply took no message of theirs, a later
 * reply has already been written, or the joined message would be too long.
 */
export async function joinSpokenWords(
  conversationId: string, userId: string, turnId: string, words: string, maxChars: number,
): Promise<JoinedWords | null> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`
    const taken = await tx.conversationMessage.findMany({
      where: { conversationId, turnId, role: 'PERSON', kind: { in: ['TEXT', 'APPROVAL_ANSWER'] } },
      orderBy: { seq: 'asc' },
    })
    const last = [...taken].reverse().find(m => m.kind === 'TEXT' && m.authorId === userId)
    if (!last) return null
    const later = await tx.conversationMessage.findFirst({
      // A reply withdrawn (its words joined, or an encouragement response they went on after) is not one that followed.
      // In the same part: each is numbered on its own, and a channel's reply is never one the person heard.
      where: { conversationId, channelId: last.channelId, seq: { gt: last.seq }, role: 'AGENT', turnId: { not: turnId }, NOT: { turnId: null }, withdrawn: false },
      select: { id: true },
    })
    if (later) return null
    const text = `${openJson<{ text: string }>(last.body).text} ${words}`
    if (text.length > maxChars) return null
    const row = await tx.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { activeTurnId: true, activeTurnLeaseUntil: true } })
    const busy = row.activeTurnId !== null && row.activeTurnLeaseUntil !== null && row.activeTurnLeaseUntil >= new Date()
    const queueState = busy ? 'WAITING' as const : null
    const joined = await tx.conversationMessage.update({ where: { id: last.id }, data: { body: sealJson({ text }), spoken: true, turnId: null, queueState } })
    const others = taken.filter(m => m.id !== last.id)
    const returned = await Promise.all(others.map(m => tx.conversationMessage.update({ where: { id: m.id }, data: { turnId: null, queueState } })))
    return { message: toMessageView(joined), returned: returned.map(toMessageView), busyWith: busy ? row.activeTurnId : null }
  })
}

/**
 * More words for a spoken message no turn has taken yet, since earlier words joined it (voice): they join it too, and
 * it is answered once, whole. Null when it is no longer waiting, or the joined message would be too long.
 */
export async function joinWaitingWords(
  conversationId: string, userId: string, messageId: string, words: string, maxChars: number,
): Promise<ConversationMessageView | null> {
  return prisma.$transaction(async (tx) => {
    // Under the row lock the claim takes, so the words are in the message before any turn takes it, or not at all.
    await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`
    const row = await tx.conversationMessage.findFirst({
      where: { id: messageId, conversationId, role: 'PERSON', kind: 'TEXT', authorId: userId, turnId: null, OR: [{ queueState: null }, { queueState: 'WAITING' }] },
    })
    if (!row) return null
    const text = `${openJson<{ text: string }>(row.body).text} ${words}`
    if (text.length > maxChars) return null
    return toMessageView(await tx.conversationMessage.update({ where: { id: row.id }, data: { body: sealJson({ text }), spoken: true } }))
  })
}

/** The reply a turn wrote, when it was an encouragement response (voice, active listening); null otherwise. */
export async function readEncouragement(conversationId: string, turnId: string): Promise<ConversationMessageView | null> {
  const row = await prisma.conversationMessage.findFirst({ where: { conversationId, turnId, role: 'AGENT', kind: 'TEXT', encouragement: true } })
  return row ? toMessageView(row) : null
}

/** A person's messages still waiting for the running reply to end, oldest first. */
export async function readWaitingMessages(conversationId: string, shown?: ViewerFilter): Promise<ConversationMessageView[]> {
  const rows = await prisma.conversationMessage.findMany({
    where: { conversationId, queueState: 'WAITING' },
    orderBy: { seq: 'asc' },
  })
  return rows.filter(row => !shown || shown.sees(row)).map(toMessageView)
}

/** The skill picked with `/` for the newest of a turn's person messages that picked one (work/pickedSkill.ts), or null. */
export async function readPickedSkillOfTurn(turnId: string): Promise<PickedSkill | null> {
  const rows = await prisma.conversationMessage.findMany({
    where: { turnId, role: 'PERSON', kind: 'TEXT' },
    orderBy: { seq: 'desc' },
    select: { body: true },
  })
  for (const row of rows) {
    const skill = pickedSkillOf(openJson<{ skill?: unknown }>(row.body).skill)
    if (skill) return skill
  }
  return null
}
