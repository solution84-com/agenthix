/**
 * The memory note (the unit's collaboration spec, section 9; security rules 8 and 19): where the one memory rule keeps
 * a person's memory out of a turn because others read the part it answers in, the probe still runs, privately, in hq.
 * When an item clears the high bar (the probe's certain tier), hq writes a short note in that person's Private
 * channel: what the agent remembers, with *Use it here* and *Not now* (memoryNote.ts).
 *
 * - **The agent is told nothing.** The note is a NOTICE, which no turn's context reads, and nothing about it is put in
 *   the turn that answers: the main answer is the same with or without it.
 * - **Nobody else sees a sign of it.** It is written in the person's own Private channel, labelled with their own
 *   space, so every read filters it out for anyone else; it moves no list order and writes no line in the main
 *   conversation (store/messages.ts writes those only for answers and results).
 * - **One note per item, at most one per turn.** An item already offered in the conversation is not offered again.
 * - **Nothing is recorded as recalled**: the item is only offered. The probe's scores and outcomes are the main turn's
 *   (turnMemory.ts), and this probe writes neither.
 *
 * The note's words are the item's own title and body, cut to a length, rather than a model's: they say exactly what is
 * remembered and nothing else, and cost no call.
 */
import { prisma } from 'wasp/server'
import type { MemoryNote, MemoryNoteBody } from '@agenthix/core'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import type { MemoryPrincipal, RecalledItem } from '../../memory/contract'
import type { ConversationHomeRef } from '../contract'
import { appendMessage } from '../store/messages'
import { openPrivateChannel } from '../store/routing'
import { conversationEvents } from '../coordinator/events'
import { openJson } from '../sealing'
import { personPlace } from '../sourcePlaces'
import { composeQuery } from './composedQuery'
import { memoryDecision } from './memoryRule'
import { isPersonIn } from '../members/reading'
import { conversationPlace } from './turnPrincipal'
import { probe as defaultProbe, type TurnProbe } from './probe'

/** The longest note: its title and the start of its body. */
export const NOTE_MAX_CHARS = 400

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** What is remembered, in one line: "Ships on Tuesdays. Sam's orders go out on Tuesdays only." */
export function rememberedLine(item: Pick<RecalledItem, 'title' | 'body'>): string {
  const text = `${oneLine(item.title)}. ${oneLine(item.body)}`
  return text.length > NOTE_MAX_CHARS ? `${text.slice(0, NOTE_MAX_CHARS - 1).trimEnd()}…` : text
}

/** The note's line, "Kernel remembers: …", and what *Use it here* posts under the person's name, "Shared from memory: …". */
export function noteWords(agentName: string, item: Pick<RecalledItem, 'title' | 'body'>): { line: string; share: string } {
  const remembered = rememberedLine(item)
  return { line: `${agentName} remembers: ${remembered}`, share: `Shared from memory: ${remembered}` }
}

/** The memory note a NOTICE's body carries, with the item it offers; null for any other NOTICE. */
export type StoredNote = MemoryNote & { itemId: string }

export function storedNoteOf(body: unknown): StoredNote | null {
  const note = (body as { memoryNote?: unknown } | null)?.memoryNote as Partial<StoredNote> | undefined
  if (!note || typeof note !== 'object' || typeof note.itemId !== 'string' || typeof note.text !== 'string') return null
  if (note.state !== 'offered' && note.state !== 'used' && note.state !== 'declined') return null
  return note as StoredNote
}

export type PrivateNoteInput = {
  conversation: ConversationHomeRef
  agentId: string
  turn: { turnId: string; trigger: 'MESSAGE' | 'REPORT' | 'CONTINUATION'; actingUserId: string | null; inputIds: readonly string[]; channelId?: string | null }
  history: readonly ConversationMessageView[]
}

export interface PrivateNoteDeps {
  /** Whether the one memory rule kept memory out because others read this part, and nothing else. */
  keptOutForOthers(input: PrivateNoteInput, personId: string): Promise<boolean>
  title(conversationId: string): Promise<string | null>
  agentName(agentId: string): Promise<string>
  probe(principal: MemoryPrincipal, query: string): Promise<TurnProbe>
  /** The items already offered to this person in this conversation. */
  offered(conversationId: string, personId: string): Promise<Set<string>>
  write(conversationId: string, personId: string, body: MemoryNoteBody & { memoryNote: StoredNote }): Promise<ConversationMessageView>
}

/** Writes the note for this turn's person when there is one to write; returns it, or null. The caller bounds its time. */
export async function offerInPrivate(input: PrivateNoteInput, deps: PrivateNoteDeps = liveNoteDeps): Promise<ConversationMessageView | null> {
  const personId = input.turn.actingUserId
  // Only a person's own message is answered for them; a report or a continuation is no question of theirs.
  if (!personId || input.turn.trigger !== 'MESSAGE') return null
  if (!(await deps.keptOutForOthers(input, personId))) return null
  const place = await conversationPlace(input.conversation)
  const principal: MemoryPrincipal = { personId, agentId: input.agentId, place }
  const found = await deps.probe(principal, composeQuery(input.history, input.turn.inputIds, await deps.title(input.conversation.id)))
  if (found.certain.length === 0) return null
  const offered = await deps.offered(input.conversation.id, personId)
  const item = found.certain.find(i => !offered.has(i.itemId))
  if (!item) return null
  const { line, share } = noteWords(await deps.agentName(input.agentId), item)
  return deps.write(input.conversation.id, personId, { text: line, memoryNote: { state: 'offered', title: item.title, text: share, itemId: item.itemId } })
}

export const liveNoteDeps: PrivateNoteDeps = {
  async keptOutForOthers(input, personId) {
    const decision = await memoryDecision(personId, {
      kind: 'turn', conversationId: input.conversation.id, channelId: input.turn.channelId ?? null, turnId: input.turn.turnId,
    })
    if (decision.allowed || decision.why !== 'others-read' || !(await isPersonIn(input.conversation.id, personId))) return false
    const user = await prisma.user.findUnique({ where: { id: personId }, select: { deactivatedAt: true } })
    return !!user && user.deactivatedAt === null
  },
  async title(conversationId) {
    return (await prisma.conversation.findUnique({ where: { id: conversationId }, select: { title: true } }))?.title ?? null
  },
  async agentName(agentId) {
    return (await prisma.agent.findUnique({ where: { id: agentId }, select: { name: true } }))?.name ?? 'The agent'
  },
  probe: defaultProbe,
  async offered(conversationId, personId) {
    const channel = await prisma.conversationChannel.findUnique({ where: { conversationId_place: { conversationId, place: personPlace(personId) } }, select: { id: true } })
    if (!channel) return new Set()
    const rows = await prisma.conversationMessage.findMany({ where: { conversationId, channelId: channel.id, role: 'PLATFORM', kind: 'NOTICE' }, select: { body: true } })
    return new Set(rows.flatMap(r => { const note = storedNoteOf(openJson(r.body)); return note ? [note.itemId] : [] }))
  },
  async write(conversationId, personId, body) {
    const channelId = await openPrivateChannel(prisma, conversationId, personId)
    const { message } = await appendMessage({
      conversationId, role: 'PLATFORM', kind: 'NOTICE', body, alsoFrom: [personPlace(personId)], onlyFrom: true, channelId,
    })
    conversationEvents.message(conversationId, message)
    return message
  },
}
