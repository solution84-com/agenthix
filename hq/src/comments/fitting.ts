/**
 * Where a message carrying comments goes (the unit's comments spec, sections 6 and 8; security rules 4 and 5): only
 * into a part of a conversation whose readers can all see every comment it carries, so everyone who reads the message
 * can see them. Decided in hq, from the records and who can access what now, never from what the client says alone.
 *
 * - **A comment on a place's file** goes into the main conversation only if every reader of it can read that place's
 *   location; otherwise only with a message in that place's channel (a file in a person's own space: their Private
 *   channel). A Send to the main conversation whose comments may go only into one place's channel goes there, the
 *   channel opened with the message if it is not yet (the one rule: hq opens a channel the first time a record must go
 *   there). The screen says so on the chip before Send. A Send to a channel never moves: it fits there or is refused.
 * - **A comment on an artefact or an attachment** goes only to its own conversation, in the part the record is in.
 * - **A reply typed in the thread** is fitted again when it is sent, since access may have changed since the comment
 *   was: it goes to the part of this conversation the comment was last sent in that the sender may post in, while
 *   every reader of that part can still see the comment; otherwise into the comment's place's channel. Never wider.
 *
 * Pure over its deps, so each case is tested on its own.
 */
import { isPlaceTarget, type LocationRef } from '@agenthix/core'
import type { CommentWhere } from './access'
import { everyReader, readersOfTarget, type PartReaderDeps, type PartTarget } from './readers'

export type FitDeps = PartReaderDeps & {
  location(loc: LocationRef, userId: string, use: 'read' | 'work'): Promise<boolean>
  /** Whether the person reads the conversation's part, and may post there; null when they do not read it. */
  part(conversationId: string, channelId: string | null, userId: string): Promise<{ mayPost: boolean } | null>
  /** The open channel of a place in this conversation, if there is one. */
  channelOf(conversationId: string, place: string): Promise<string | null>
}

export const NOT_HERE_RECORD = "This comment is on another conversation's artefact or file; send it there."
export const NOT_HERE_PLACE = "Not everyone who reads this part of the conversation can see this file's place, so the comment can't go here."
export const NOT_HERE_PLACES = "These comments are on files of different places that not everyone here can see; send each place's comments in a message of their own."
/**
 * One answer for a comment never sent here and one sent only where the sender cannot post: telling them apart would say
 * that it went to a part of this conversation they do not read (rule 3).
 */
export const NOT_SENT_HERE = "This comment was not sent where you can post in this conversation, so a reply can't go here."
export const NOT_POSTABLE = NOT_SENT_HERE

/** The place a comment on a place's file belongs to, as a channel names it; null for an artefact's or attachment's. */
export function placeOfComment(comment: CommentWhere): string | null {
  if (!isPlaceTarget(comment.file)) return null
  const loc = comment.file.loc
  return `${loc.ownerType === 'user' ? 'person' : 'project'}:${loc.ownerId}`
}

/** Null when the comment fits the part; otherwise why not, in words. */
export async function fitRefusal(comment: CommentWhere, conversationId: string, target: PartTarget | string | null, deps: PartReaderDeps & Pick<FitDeps, 'location'>): Promise<string | null> {
  const part: PartTarget = target !== null && typeof target === 'object' ? target : { channelId: target, place: null }
  if (isPlaceTarget(comment.file)) {
    const loc = comment.file.loc
    return (await everyReader(conversationId, part, u => deps.location(loc, u, 'read'), deps)) ? null : NOT_HERE_PLACE
  }
  // A record is in a part that exists; a channel not opened yet holds none.
  if (part.channelId === null && part.place !== null) return NOT_HERE_RECORD
  return comment.conversationId === conversationId && comment.channelId === part.channelId ? null : NOT_HERE_RECORD
}

export type Fitted = { target: PartTarget } | { refused: string }

/** The place's channel, as it is now: open, or to be opened with the message. */
async function channelTarget(conversationId: string, place: string, deps: FitDeps): Promise<PartTarget> {
  return { channelId: await deps.channelOf(conversationId, place), place }
}

/** The sender reads the part and may post there (for a channel not opened yet: they are among its readers). */
async function senderPosts(conversationId: string, target: PartTarget, userId: string, deps: FitDeps): Promise<boolean> {
  if (target.channelId === null && target.place !== null) return (await readersOfTarget(conversationId, target, deps)).includes(userId)
  return (await deps.part(conversationId, target.channelId, userId))?.mayPost === true
}

async function firstRefusal(comments: readonly CommentWhere[], conversationId: string, target: PartTarget, deps: FitDeps): Promise<string | null> {
  for (const c of comments) {
    const why = await fitRefusal(c, conversationId, target, deps)
    if (why) return why
  }
  return null
}

/** Into the one place's channel every comment that does not fit `from` may go to, if there is one. */
async function intoPlaceChannel(comments: readonly CommentWhere[], conversationId: string, from: PartTarget, userId: string, deps: FitDeps): Promise<Fitted> {
  const unfit: CommentWhere[] = []
  for (const c of comments) if (await fitRefusal(c, conversationId, from, deps)) unfit.push(c)
  if (unfit.some(c => placeOfComment(c) === null)) return { refused: NOT_HERE_RECORD }
  const places = new Set(unfit.map(placeOfComment))
  if (places.size !== 1) return { refused: NOT_HERE_PLACES }
  const target = await channelTarget(conversationId, [...places][0]!, deps)
  const why = await firstRefusal(comments, conversationId, target, deps)
  if (why) return { refused: why }
  if (!(await senderPosts(conversationId, target, userId, deps))) return { refused: NOT_HERE_PLACE }
  return { target }
}

/**
 * Send to chat: the part asked for when every comment fits it; from the main conversation, the one place's channel
 * they may all go to instead; otherwise refused whole, with why.
 */
export async function fitSend(comments: readonly CommentWhere[], conversationId: string, asked: PartTarget, userId: string, deps: FitDeps): Promise<Fitted> {
  const why = await firstRefusal(comments, conversationId, asked, deps)
  if (!why) return { target: asked }
  if (asked.channelId !== null || asked.place !== null) return { refused: why }
  return intoPlaceChannel(comments, conversationId, asked, userId, deps)
}

export type SendFacts = { conversationId: string; channelId: string | null; at: Date }

/**
 * A reply from the thread (rule 5): to the part the comment was sent in (the one asked for, or the latest the sender
 * may post in), fitted again now; when that part's readers can no longer all see it, into the comment's place's
 * channel. `others` are any further comments the reply's message carries, which must fit where it goes.
 */
export async function fitReply(comment: CommentWhere, sends: readonly SendFacts[], others: readonly CommentWhere[], conversationId: string, asked: PartTarget | null, userId: string, deps: FitDeps): Promise<Fitted> {
  const here = sends.filter(s => s.conversationId === conversationId).sort((a, b) => b.at.getTime() - a.at.getTime())
  if (here.length === 0) return { refused: NOT_SENT_HERE }
  let start: PartTarget | null = null
  if (asked) {
    if (!here.some(s => s.channelId === asked.channelId)) return { refused: NOT_SENT_HERE }
    start = asked
  } else {
    for (const channelId of new Set(here.map(s => s.channelId))) {
      if ((await deps.part(conversationId, channelId, userId))?.mayPost) { start = { channelId, place: null }; break }
    }
    if (!start) return { refused: NOT_POSTABLE }
  }
  const all = [comment, ...others]
  if (!(await firstRefusal(all, conversationId, start, deps))) return { target: start }
  // The part's readers changed: the comment's place's channel, and nowhere wider.
  const place = placeOfComment(comment)
  if (!place) return { refused: NOT_HERE_RECORD }
  const target = await channelTarget(conversationId, place, deps)
  if (target.channelId !== null && target.channelId === start.channelId) return { refused: NOT_HERE_PLACE }
  const why = await firstRefusal(all, conversationId, target, deps)
  if (why) return { refused: why }
  if (!(await senderPosts(conversationId, target, userId, deps))) return { refused: NOT_HERE_PLACE }
  return { target }
}
