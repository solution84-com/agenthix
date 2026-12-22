/**
 * The words of a shared conversation's parts (the unit's collaboration spec, section 5, *One timeline*), apart from
 * React: a block's mark, the message box's *To:* and who can read what is typed, the line when a place is lost, and
 * the two lines hq writes in place of an answer. Nothing on screen is called a channel.
 */
import { pressFailureAnd } from '../../../shared/failureWords'
import type { ConversationPartRef, ConversationPartView, SharedFrom } from '@agenthix/core'

/** "A", "A and B", "A, B and C". */
export function listed(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** A person named from an id: the viewer is "you"; someone no read names (erased, or not yet read) is "A teammate". */
export type NameOf = (personId: string) => string

export const SOMEONE = 'A teammate'

/**
 * The mark at the head of a place's block: "Payments only · you and Kernel". `agents` are the agents that read the
 * part, as hq names them (`agents`, since 1.9), or, from an older hq, those seen answering there.
 */
export function placeMark(part: Extract<ConversationPartView, { kind: 'place' }>, myId: string | null, nameOf: NameOf, agents: readonly string[]): string {
  const people = part.people.filter(p => p !== myId).map(nameOf)
  const who = [...(myId && part.people.includes(myId) ? ['you'] : []), ...people, ...agents]
  return who.length > 0 ? `${part.name} only · ${listed(who)}` : `${part.name} only`
}

export const ONLY_YOU = 'Only you'

/** The *To:* button's words. */
export function toLabel(part: ConversationPartView | null): string {
  if (!part || part.kind === 'main') return 'To: everyone'
  return part.kind === 'place' ? `To: ${part.name} only` : 'To: only you'
}

/** The menu's row for a part. */
export function toChoiceLabel(part: ConversationPartView): string {
  if (part.kind === 'main') return 'Everyone'
  return part.kind === 'place' ? `${part.name} only` : 'Only you'
}

/** The *Reply in* press of a block. */
export function replyInLabel(part: ConversationPartView): string {
  return part.kind === 'place' ? `Reply in ${part.name}` : 'Reply only to you'
}

/** The members other than the viewer, as the header names them. */
export type Other = { kind: 'person' | 'agent'; id: string; name: string }

/**
 * The line under the message box: exactly who can read what is typed. Everyone: every member. A place: its people
 * and the agents seen answering there, then the people who cannot ("· not Mia or Scout"). Only you: the viewer alone.
 */
export function readersLine(part: ConversationPartView, others: readonly Other[], placeAgents: readonly string[] = []): string {
  if (part.kind === 'main') return `${listed(['You', ...others.map(o => o.name)])} can read it`
  if (part.kind === 'private') return 'Only you can read it'
  const people = others.filter(o => o.kind === 'person')
  const readers = people.filter(p => part.people.includes(p.id)).map(p => p.name)
  const not = people.filter(p => !part.people.includes(p.id)).map(p => p.name)
  const line = `${listed(['You', ...readers, ...placeAgents])} can read it`
  return not.length > 0 ? `${line} · not ${not.join(' or ')}` : line
}

/** Under the box while Send waits for the parts (handler 11: a refused control's reason, in place). */
export function sendHeldWords(held: 'reading' | 'failed', error?: unknown): string {
  return held === 'reading'
    ? 'Checking who can read it…'
    : `Who can read it could not be checked: ${pressFailureAnd(error, undefined, 'Send waits until it can.')}`
}

/** The placeholder of a box that offers the choice and sends to everyone. */
export const MESSAGE_EVERYONE = 'Message everyone…'

/** The line where a lost place's blocks were (spec section 8, *Losing access to a place*). */
export function lostLine(name: string): string {
  return `You no longer have access to ${name}, so what was shared only with people who can access it is no longer shown to you.`
}

/** In place of a conversation the viewer was removed from while it was open: nothing of it is shown. */
export const REMOVED_WORDS = 'You are no longer in this conversation, so nothing of it is shown.'

/** What a part reference sends: absent for the main conversation, as a box without the choice sends. */
export function sendRef(part: ConversationPartView | null): ConversationPartRef | undefined {
  if (!part || part.kind === 'main') return undefined
  return part.kind === 'place' ? { kind: 'place', channelId: part.channelId } : { kind: 'private' }
}

/** Whether two parts are the same part. */
export function samePart(a: ConversationPartView | null, b: ConversationPartView | null): boolean {
  if (!a || !b || a.kind !== b.kind) return false
  return a.kind !== 'place' || (b.kind === 'place' && a.channelId === b.channelId)
}

/**
 * Whether a notice is the line hq writes in the main conversation in place of an answer in a project ("Kernel answered
 * in Payments. Only people who can access Payments see it."), for a viewer hq gives no mark to (they cannot access the
 * project): only to draw it as a line about the parts. Which project it names is never read from here.
 */
export function isPlaceAnswerLine(text: string): boolean {
  const m = /^.+ answered in (.+)\. Only people who can access (.+) see it\.$/.exec(text)
  return !!m && m[1] === m[2]
}

/** The private answer's line, naming the person from the id it carries: "Kernel answered Mia privately." */
export function privateAnswerWords(text: string, name: string): string {
  const m = /^(.+) answered privately\.$/.exec(text)
  return m ? `${m[1]} answered ${name} privately.` : text
}

/** "shared from Payments" after the sharer's name. */
export function sharedFromWords(from: SharedFrom, mine: boolean): string {
  if (from.kind === 'project') return `shared from ${from.name}`
  if (from.kind === 'memory') return 'shared from memory'
  return mine ? 'shared from Only you' : 'shared from a part only they read'
}

/** The words *Use it here* posts begin so; the bubble shows the memory's own words. */
const MEMORY_PREFIX = 'Shared from memory: '
export function sharedText(text: string, from: SharedFrom): string {
  return from.kind === 'memory' && text.startsWith(MEMORY_PREFIX) ? text.slice(MEMORY_PREFIX.length) : text
}

/** Where a share comes from, in the preview's title and warning. */
export function fromName(from: SharedFrom): string {
  if (from.kind === 'project') return from.name
  return from.kind === 'memory' ? 'your memory' : 'Only you'
}

/** The preview's warning (spec section 5, *Share*). */
export function shareWarning(from: SharedFrom, cannotAccess: readonly string[]): string {
  const source = fromName(from)
  const including = cannotAccess.length === 0 ? ''
    : from.kind === 'project'
      ? `, including ${listed(cannotAccess)}, who can't access ${source},`
      : `, including ${listed(cannotAccess)},`
  return `Everyone in this conversation will see it${including} and anyone who joins later. Shared under your name.`
}

/** The memory note's block after an answer. */
export function memoryNoteAnswered(state: 'used' | 'declined'): string {
  return state === 'used'
    ? 'You chose Use it here: your memory note was shared into the conversation, under your name.'
    : 'You chose Not now: the note stays here, only yours.'
}
