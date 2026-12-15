/**
 * Who sees a comment, and who may post on it (the unit's comments spec, section 8; security rules 1, 2, 9 and 10).
 * Decided in hq from what the comment is on, at every read, never once and trusted afterwards:
 *
 * - **On a file in a place:** whoever may read that place's location (the file-open rule: who may read its
 *   project's work, or the person alone for their own space). Posting needs them to work there (not once it is closed).
 * - **On an artefact or an attachment:** whoever can read the part of the conversation the record is in, and sees the
 *   record itself. Posting needs them to be able to post in that conversation.
 * - **An agent's reply's words** are read only by someone who can read the part of the conversation it was written in
 *   and can access every place its turn read; anyone else sees "replied in a conversation" and its move.
 * - **A send names its conversation** only to someone who can read it.
 *
 * Pure over its deps, so each rule is tested on its own; `accessDeps.ts` gives the live ones.
 */
import type { LocationRef } from '@agenthix/core'
import { isPlaceTarget, isArtefactTarget, type CommentTarget } from '@agenthix/core'

export interface CommentAccessDeps {
  /** Whether the person may read (`read`) or work in (`work`) a place's location: the file-open rule. */
  location(loc: LocationRef, userId: string, use: 'read' | 'work'): Promise<boolean>
  /** Whether the person reads the conversation's part (and may post there); null when they do not read it. */
  part(conversationId: string, channelId: string | null, userId: string): Promise<{ mayPost: boolean } | null>
  /** Whether the person can access a place, `project:<id>` or `person:<id>`, now. */
  place(place: string, userId: string): Promise<boolean>
  /** Whether the record a comment is on is one this person sees (an artefact published, an attachment sent). */
  recordSeen(target: CommentTarget, userId: string): Promise<boolean>
}

/** What a comment's visibility is decided from: what it is on, and for a record's comment, where that record is. */
export type CommentWhere = { file: CommentTarget; conversationId: string | null; channelId: string | null }

/** Whether the person sees what the comment is on, and may post there; null when they do not see it. */
export async function seesTarget(where: CommentWhere, userId: string, deps: CommentAccessDeps): Promise<{ mayPost: boolean } | null> {
  if (isPlaceTarget(where.file)) {
    if (!(await deps.location(where.file.loc, userId, 'read'))) return null
    return { mayPost: await deps.location(where.file.loc, userId, 'work') }
  }
  if (!where.conversationId) return null
  const part = await deps.part(where.conversationId, where.channelId, userId)
  if (!part) return null
  if (!(await deps.recordSeen(where.file, userId))) return null
  return part
}

/** Where an agent's reply was written and what its turn read. */
export type AgentReplyFacts = { writtenInConversationId: string | null; writtenInChannelId: string | null; readPlaces: readonly string[] }

/** Whether the person may read an agent's reply's words (rule 9). */
export async function readsAgentWords(reply: AgentReplyFacts, userId: string, deps: Pick<CommentAccessDeps, 'part' | 'place'>): Promise<boolean> {
  if (!reply.writtenInConversationId) return false
  if (!(await deps.part(reply.writtenInConversationId, reply.writtenInChannelId, userId))) return false
  for (const place of reply.readPlaces) if (!(await deps.place(place, userId))) return false
  return true
}

/** Whether the person may know a conversation a send or reply names (rule 3). */
export async function readsConversation(conversationId: string, channelId: string | null, userId: string, deps: Pick<CommentAccessDeps, 'part'>): Promise<boolean> {
  return (await deps.part(conversationId, channelId, userId)) !== null
}

/** The deps with each answer asked once: a list asks about the same place and conversation many times. */
export function cachedDeps(deps: CommentAccessDeps): CommentAccessDeps {
  const memo = new Map<string, Promise<unknown>>()
  const once = <T>(key: string, ask: () => Promise<T>): Promise<T> => {
    let answer = memo.get(key) as Promise<T> | undefined
    if (!answer) memo.set(key, (answer = ask()))
    return answer
  }
  return {
    location: (loc, user, use) => once(`l|${use}|${user}|${loc.ownerType}|${loc.ownerId}|${loc.workspaceId ?? ''}|${loc.taskId ?? ''}`, () => deps.location(loc, user, use)),
    part: (c, ch, user) => once(`c|${user}|${c}|${ch ?? ''}`, () => deps.part(c, ch, user)),
    place: (p, user) => once(`p|${user}|${p}`, () => deps.place(p, user)),
    recordSeen: (t, user) => once(`r|${user}|${isArtefactTarget(t) ? t.artefact : 'attachment' in t ? t.attachment : ''}`, () => deps.recordSeen(t, user)),
  }
}
