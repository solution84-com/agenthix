/**
 * The window of the lead's context (context.ts): every message since the last compaction, verbatim, up to the last
 * one this turn answers, as the model reads them.
 */
import { pickedSkillOf } from '@agenthix/core'
import type { LeadMessage } from '../contract'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { unseenWithdrawn } from '../../shared/conversations/withdrawn'
import { bySeq, type MessageOrder } from './partRead'
import type { OpenedSegment } from '../long/block'
import { answerForLead, approvalForLead, resultForLead } from './cards'
import { madeForLead } from './startedWords'
import { pickedSkillNote } from '../work/pickedSkill'
import { outcomeForLead } from '../../assets/proposals/types'
import { usernames } from '../../projects/onBehalfOfOperations'
import { joinLead, withShared } from '../shared/forLead'
import { withComments } from '../../comments/copies'

/** The people who spoke in a conversation, by id: named only where more than one did, so one person's alone read as before. */
export type Speakers = ReadonlyMap<string, string>

export function personAuthors(history: readonly ConversationMessageView[]): string[] {
  const ids = history.filter(m => m.role === 'PERSON' && m.kind === 'TEXT' && m.authorId).map(m => m.authorId as string)
  return [...new Set(ids)]
}

/** Who said what, for a conversation several people share (a task's thread); undefined when one person spoke. */
export async function speakersOf(history: readonly ConversationMessageView[]): Promise<Speakers | undefined> {
  const authors = personAuthors(history)
  if (authors.length < 2) return undefined
  return usernames(authors)
}

export const INTERRUPTED_HERE = '[The person stopped this reply here; nothing after it was said to them.]'

/** A reply's words, then what it started or set (finding 34): kept on its steps, so it holds across reloads. */
function withMade(words: string, steps: Parameters<typeof madeForLead>[0]): string {
  const made = madeForLead(steps)
  if (!made) return words
  return words.trim() ? `${words}\n\n${made}` : made
}

/**
 * What the record holds, as the model reads it: what was said, in order, each side's run of messages as one.
 * `self`: the reading agent's name, so a request from another agent's task run is named as theirs.
 */
export function asLead(message: ConversationMessageView, self?: string, speakers?: Speakers): LeadMessage | null {
  if (message.queueState === 'CANCELLED' || unseenWithdrawn(message)) return null
  switch (message.kind) {
    case 'TEXT':
      if (message.role === 'PERSON') {
        const skill = pickedSkillOf(message.body.skill)
        const said = skill ? `${message.body.text}\n\n${pickedSkillNote(skill)}` : message.body.text
        const words = withShared(withComments(said, message.body as { commentCopies?: unknown }), message.id, message.body)
        // Where several people speak, each message says whose it is: the run of them joins into one turn of the model's.
        if (speakers && message.authorId) return { role: 'user', ...words, content: `${speakers.get(message.authorId) ?? 'Someone'}: ${words.content}` }
        return { role: 'user', ...words }
      }
      // A reply stopped or spoken over keeps only what was said: the lead is told it was cut there.
      if (message.interrupted) {
        const heard = message.body.text.trim()
        return { role: 'assistant', content: `${withMade(heard, message.body.thinking?.steps)}\n\n${INTERRUPTED_HERE}`.trimStart() }
      }
      return { role: 'assistant', content: withMade(message.body.text, message.body.thinking?.steps) }
    case 'FAILED': {
      const said = withMade(message.body.partialText ?? '', message.body.thinking?.steps)
      return said ? { role: 'assistant', content: said } : null
    }
    case 'SUMMARISED':
      // A compaction's marker: the compaction block already holds what it says.
      if (message.body.segmentId) return null
      return { role: 'user', content: `Summary of the conversation so far:\n\n${message.body.summary}` }
    case 'RESULT':
      return { role: 'user', content: resultForLead(message.body) }
    case 'APPROVAL_REQUEST':
      return { role: 'user', content: approvalForLead(message.body, self) }
    case 'APPROVAL_ANSWER':
      return { role: 'user', content: answerForLead(message.body) }
    case 'ACTION': {
      // A proposed skill's review, told on the next turn (skills spec part 5); every other action line is the lead's own.
      const outcome = outcomeForLead(message.body)
      return outcome ? { role: 'user', content: outcome } : null
    }
    default:
      return null
  }
}

/**
 * The messages up to the last one this turn answers, and the index of the last one wholly from before this
 * turn — where a cache breakpoint may go. A person's message another turn has still to answer is left out, and
 * so is a card awaiting another turn (`awaiting`): the turn that presents it reads it.
 */
export function leadMessages(
  history: readonly ConversationMessageView[],
  inputIds: readonly string[],
  awaiting: ReadonlySet<string> = new Set(),
  self?: string,
  speakers?: Speakers,
  order: MessageOrder = bySeq,
): { messages: LeadMessage[]; cacheAfter?: number; readIds: string[] } {
  const ordered = [...history].sort(order)
  // By position, not by number: a channel's part reads two numberings as one, in time order.
  const inputAt = ordered.flatMap((m, at) => (inputIds.includes(m.id) ? [at] : []))
  const firstInput = Math.min(...inputAt)
  const lastInput = Math.max(...inputAt)
  const messages: LeadMessage[] = []
  const readIds: string[] = []
  let cacheAfter: number | undefined
  for (const [at, message] of ordered.entries()) {
    if (at > lastInput) break
    if (message.role === 'PERSON' && (message.kind === 'TEXT' || message.kind === 'APPROVAL_ANSWER') && message.turnId === null && !inputIds.includes(message.id)) continue
    if (awaiting.has(message.id) && !inputIds.includes(message.id)) continue
    const lead = asLead(message, self, speakers)
    if (!lead) continue
    readIds.push(message.id)
    const before = at < firstInput
    const last = messages[messages.length - 1]
    if (last && last.role === lead.role && lead.role !== 'tool') {
      messages[messages.length - 1] = joinLead(last, lead)
      // A message from before that this turn's input joins is no longer stable.
      if (!before && cacheAfter === messages.length - 1) cacheAfter = messages.length > 1 ? messages.length - 2 : undefined
    } else {
      messages.push(lead)
    }
    if (before) cacheAfter = messages.length - 1
  }
  return { messages, cacheAfter, readIds }
}

/** Messages in order as the model reads them, each side's run joined: what a compaction folds. */
export function joinedMessages(history: readonly ConversationMessageView[], speakers?: Speakers): LeadMessage[] {
  const messages: LeadMessage[] = []
  for (const message of [...history].sort((a, b) => a.seq - b.seq)) {
    const lead = asLead(message, undefined, speakers)
    if (!lead) continue
    const last = messages[messages.length - 1]
    if (last && last.role === lead.role && lead.role !== 'tool') {
      messages[messages.length - 1] = joinLead(last, lead)
    } else {
      messages.push(lead)
    }
  }
  return messages
}

/** The window: the messages after the latest segment's span. */
export function windowOf<T extends { seq: number }>(history: readonly T[], segments: readonly OpenedSegment[]): T[] {
  // Several segments may fold one span (one per source-place set, long/compactor.ts): the window starts after the last.
  const after = segments.reduce((last, s) => Math.max(last, s.lastSeq), 0)
  return history.filter(m => m.seq > after)
}
