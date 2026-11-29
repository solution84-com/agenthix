/**
 * Who in a conversation's socket room is sent an event (adr-0206: every surface filters per viewer). The room
 * `conversation:<id>` is joined by anyone who may read the conversation; its readers do not all read the same things,
 * so each event goes only to the sockets of people the one rule (members/reading.ts) lets see what it carries:
 *
 * - an event about a written record (a message, an operation and its lines, an artefact, a comment): the people who
 *   may see that record now;
 * - an event of a running turn (its streamed text, its steps, its state): the people entitled to the turn's part
 *   when its first event was sent, whether or not their screen had joined the room by then. A turn is built for one
 *   part and is given nothing a reader of that part cannot access (coordinator/partTools.ts, members/parts.ts), so
 *   its readers at the start are exactly who may be streamed to: every member for a main-conversation turn, a
 *   channel's readers for a channel's. Someone who becomes entitled during the turn gets nothing of it until its
 *   reply is written. A task's conversation cuts no part: it is its task's project's readers from whom the
 *   conversation then hid nothing (entitledAudience.ts), never whoever is in the room.
 */
import type { ReadRecord } from '../members/reading'

/**
 * The live answers against hq's records (entitledAudience.ts), given by the socket room's module when it loads
 * (socketRoom.ts). They are handed in rather than imported: this file is imported by `events.ts`, which almost every
 * part of a conversation imports, so it must load nothing but types. A process that never loads the socket room has
 * no room to send to; were an event to reach here without them, it is not sent.
 */
export interface LiveAudience { audienceDeps: AudienceDeps }
let provided: LiveAudience | null = null
export function provideAudience(live: LiveAudience | null): void { provided = live }
function live(): LiveAudience {
  if (!provided) throw new Error('The socket room has not said how an event is decided')
  return provided
}

/**
 * What an event is about: a record by its id, a running turn, one channel (told to those who read it), or nothing a
 * reader could be kept from.
 */
export type EmitLabel = { message: string } | { operation: string } | { artefact: string } | { comment: string } | { channel: string } | { turn: string } | 'open'

interface RoomSocket { data?: { user?: { id: string } }; emit(event: string, payload: unknown): unknown }
export interface RoomEmitter {
  to(room: string): { emit(event: string, payload: unknown): unknown }
  in?(room: string): { fetchSockets(): Promise<RoomSocket[]> }
}

export interface AudienceDeps {
  /** The record a label names, as the rule reads it; null when it is gone or is not this conversation's. */
  record(conversationId: string, label: Exclude<EmitLabel, 'open' | { turn: string }>): Promise<ReadRecord | null>
  maySee(conversationId: string, record: ReadRecord, userId: string): Promise<boolean>
  /** Whether the conversation hides nothing from this person now. */
  seesAll(conversationId: string, userId: string): Promise<boolean>
  /**
   * Who this turn streams to, now: the readers of the part it answers in (a task's thread: its project's readers from
   * whom it hides nothing). Hq's own always answers; null, from a stand-in, takes the audience from the room.
   */
  startingAudience?(conversationId: string, turnId: string): Promise<ReadonlySet<string> | null>
  /**
   * What the event carries to each receiver (store/timelineEvents.ts): a message in its timeline
   * form, the part a turn or an operation is in, counts of only what the receiver may see. Null: sent as it is.
   */
  shownAs?(conversationId: string, event: string, payload: unknown): Promise<((userId: string) => Promise<unknown>) | null>
}

/** Each running turn's audience, decided at its first event; the oldest forgotten past `TURNS_KEPT`. */
const TURNS_KEPT = 500
const turnAudiences = new Map<string, Promise<Set<string>>>()

export function forgetTurnAudiences(): void { turnAudiences.clear() }

function audienceOfTurn(conversationId: string, turnId: string, present: readonly string[], deps: AudienceDeps): Promise<Set<string>> {
  const key = `${conversationId}/${turnId}`
  let audience = turnAudiences.get(key)
  if (!audience) {
    audience = (async () => {
      // By entitlement, not by presence: a new conversation's screen joins its room after the turn has begun.
      const readers = await deps.startingAudience?.(conversationId, turnId)
      if (readers) return new Set(readers)
      const entitled = new Set<string>()
      for (const userId of new Set(present)) if (await deps.seesAll(conversationId, userId)) entitled.add(userId)
      return entitled
    })()
    turnAudiences.set(key, audience)
    if (turnAudiences.size > TURNS_KEPT) turnAudiences.delete(turnAudiences.keys().next().value!)
  }
  return audience
}

/**
 * After a change of membership or access (collaboration safeguards, section 5): each running turn's audience is
 * asked again, and anyone who no longer reads the turn's part (a member, and for a channel's turn someone who can
 * access its place), or who is named in `gone` (taken out of it), is sent nothing more of that turn and no replay
 * of it. Reading the part is the question, not whether the conversation hides some other place from them: a turn is
 * given nothing its part's readers cannot access. Nobody is ever added. Where no part is cut (a task's conversation)
 * the question is whether the conversation hides anything from them, as when the turn began. Only `userIds` are asked again, or everyone with none named.
 * A check that cannot answer takes them out too: they lose only the stream, never the written reply.
 */
export async function recheckTurnAudiences(userIds?: Iterable<string>, gone?: { conversationId: string; userIds: Iterable<string> }, given?: AudienceDeps): Promise<void> {
  if (turnAudiences.size === 0) return
  const only = userIds ? new Set(userIds) : null
  const removed = gone ? new Set(gone.userIds) : new Set<string>()
  const deps = given ?? provided?.audienceDeps
  for (const [key, pending] of [...turnAudiences]) {
    const conversationId = key.slice(0, key.indexOf('/'))
    const turnId = key.slice(key.indexOf('/') + 1)
    const audience = await pending.catch(() => new Set<string>())
    // The part's readers now, asked once for the turn; `undefined` when that could not be asked.
    let readers: ReadonlySet<string> | null | undefined
    let asked = false
    const readersNow = async () => {
      if (!asked) { asked = true; readers = deps?.startingAudience ? await deps.startingAudience(conversationId, turnId).catch(() => undefined) : null }
      return readers
    }
    for (const userId of [...audience]) {
      if (gone && gone.conversationId === conversationId && removed.has(userId)) { audience.delete(userId); continue }
      if (only && !only.has(userId)) continue
      const part = await readersNow()
      const still = part === undefined || !deps ? false : part ? part.has(userId) : await deps.seesAll(conversationId, userId).catch(() => false)
      if (!still) audience.delete(userId)
    }
  }
}

/** Of the people present in the room, those the event may be sent to. */
export async function entitledAmong(conversationId: string, label: EmitLabel, present: readonly string[], given?: AudienceDeps): Promise<Set<string>> {
  const deps = given ?? live().audienceDeps
  if (label === 'open') return new Set(present)
  if ('turn' in label) {
    const audience = await audienceOfTurn(conversationId, label.turn, present, deps)
    return new Set(present.filter(userId => audience.has(userId)))
  }
  const record = await deps.record(conversationId, label)
  const entitled = new Set<string>()
  if (!record) {
    // A comment already deleted has no record to decide from: its going is told only to those the conversation hides nothing from.
    if ('comment' in label) for (const userId of new Set(present)) if (await deps.seesAll(conversationId, userId)) entitled.add(userId)
    return entitled
  }
  for (const userId of new Set(present)) if (await deps.maySee(conversationId, record, userId)) entitled.add(userId)
  return entitled
}

/** Whether a socket joining now may be sent what the running turn has streamed: only someone in its audience. */
export async function mayReplayTurn(conversationId: string, turnId: string, userId: string): Promise<boolean> {
  const audience = turnAudiences.get(`${conversationId}/${turnId}`)
  return audience ? (await audience).has(userId) : false
}

/** One chain per conversation, so events decided one after another are sent in the order they were given. */
const chains = new Map<string, Promise<void>>()

async function sendFiltered(emitter: RoomEmitter, room: string, conversationId: string, event: string, payload: unknown, label: EmitLabel): Promise<void> {
  // An emitter that cannot name its sockets cannot be filtered: nothing is sent, and screens read the record instead.
  const sockets = emitter.in ? await emitter.in(room).fetchSockets() : []
  const present = sockets.flatMap(s => (s.data?.user?.id ? [s.data.user.id] : []))
  const entitled = await entitledAmong(conversationId, label, present)
  const shown = await live().audienceDeps.shownAs?.(conversationId, event, payload) ?? null
  for (const socket of sockets) {
    const userId = socket.data?.user?.id
    if (userId && entitled.has(userId)) socket.emit(event, shown ? await shown(userId) : payload)
  }
}

/** Sends an event to the conversation's room: only to those entitled to what it carries. */
export function emitToConversation(emitter: RoomEmitter | undefined, room: string, conversationId: string, event: string, payload: unknown, label: EmitLabel): void {
  if (!emitter) return
  const pending = chains.get(conversationId)
  const next = (pending ?? Promise.resolve())
    .then(() => sendFiltered(emitter, room, conversationId, event, payload, label))
    // An event that could not be decided is not sent: a screen reads the record, which is filtered, instead.
    .catch(() => undefined)
    .finally(() => { if (chains.get(conversationId) === next) chains.delete(conversationId) })
  chains.set(conversationId, next)
}
