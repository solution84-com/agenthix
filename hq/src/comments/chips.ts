/**
 * A sent message's comment chips (the unit's comments spec, section 6, *A comment chip in a sent message*; security
 * rules 2 and 18): each comment the message carried, as it is now while it exists and the reader sees it; once it is
 * removed, from the message's own copy, reading "resolved and cleared" (or "cleared with its file"), opening nothing.
 *
 * Filtered again at this read: a reader who cannot see a live comment, or the place a copy's comment came from, gets
 * nothing of it, not even that it was there.
 */
import { HttpError, prisma } from 'wasp/server'
import { maySeeRecord } from '../conversations/members/reading'
import type { MessageCommentChip } from '@agenthix/core'
import { requireConversationReader } from '../conversations/readingRule'
import { openJson } from '../conversations/sealing'
import { cachedDeps, seesTarget } from './access'
import { commentAccessDeps } from './accessDeps'
import { copiesOfBody } from './copies'
import { findComment, threadsOf } from './records'
import { requireUser, viewsFor } from './reading'
import { nameDeps } from './names'

type Ctx = { user?: { id: string } | null }

export const getMessageComments = async (args: { conversationId: string; messageId: string }, context: Ctx): Promise<{ chips: MessageCommentChip[] }> => {
  const userId = requireUser(context)
  const ref = await requireConversationReader(args?.conversationId, userId)
  if (typeof args.messageId !== 'string') throw new HttpError(404, 'Message not found')
  const message = await prisma.conversationMessage.findFirst({ where: { id: args.messageId, conversationId: ref.id }, select: { body: true, channelId: true, sourcePlaces: true } })
  if (!message || !(await maySeeRecord(ref.id, message, userId))) throw new HttpError(404, 'Message not found')
  const access = cachedDeps(commentAccessDeps)
  // The message's own part must be readable to this person, as every record of a channel is.
  if (!(await access.part(ref.id, message.channelId, userId))) throw new HttpError(404, 'Message not found')
  const copies = copiesOfBody(openJson(message.body))

  const chips: MessageCommentChip[] = []
  for (const copy of copies) {
    const live = await findComment(copy.id)
    if (live) {
      const seen = await seesTarget(live, userId, access)
      if (!seen) continue
      const [thread] = await threadsOf([live])
      const [comment] = await viewsFor([thread], userId, seen.mayPost, () => 'unknown', access)
      chips.push({ id: copy.id, state: 'live', comment })
      continue
    }
    if (copy.sourcePlace && !(await access.place(copy.sourcePlace, userId))) continue
    const why = 'attachment' in copy.file || 'artefact' in copy.file ? 'file' : 'resolved'
    // The author's name as hq names them now, never the copy's: an erased person reads "Former member".
    const byName = copy.by.id ? (await nameDeps.people([copy.by.id], userId)).get(copy.by.id)?.name ?? null : null
    chips.push({ id: copy.id, state: 'cleared', why, copy: { on: copy.on, part: copy.part, says: copy.says, by: copy.by.id, byName } })
  }
  return { chips }
}
