/**
 * Sharing an artefact (the unit's artefacts spec, section 9; collaboration security rule 6; artefacts security rule
 * 11): the preview names every file, then the share copies every one of them into a **snapshot**, a new artefact of
 * the main conversation with no source place, posted as the sharer's own message labelled with where it came from.
 * The snapshot keeps the channel's place on its record (`madeInPlace`) and the artefact it came from
 * (`sharedFromArtefactId`), neither ever given to a client, so no link back reaches a screen; it does not follow later
 * publishes. Sharing the same artefact again replaces the live snapshot's files, as a publish does (a new content id,
 * one conditional write, the old set removed after), and posts a new message carrying it.
 *
 * Nothing is half-copied: the whole set is written under the snapshot's own content id before anything names it; the
 * record and the message are then written in one transaction, under the conversation's lock, only if the artefact
 * still shows what the preview listed. Any failure removes the written set, so a share either exists whole or not at
 * all.
 */
import { randomBytes } from 'node:crypto'
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import {
  artefactContentId, makeArtefactId, type ArtefactSharePreview, type GetArtefactSharePreviewArgs,
  type ShareConversationArtefactArgs, type ShareConversationArtefactResult,
} from '@agenthix/core'
import { requireConversationReader, requireConversationSpeaker } from '../readingRule'
import { inTimeline } from '../store/timeline'
import { conversationEvents } from '../coordinator/events'
import { openJson } from '../sealing'
import { conversationContentStore, contentItem, type ContentStore } from '../../artefacts/content'
import { emitArtefactChange } from '../../artefacts/rows'
import { postShareIn } from './post'
import { PREVIEW_CHANGED } from './operations'
import { artefactPreviewKeyOf, artefactPreviewOf, artefactShareSourceFor, ARTEFACT_SHARE_NOT_FOUND } from './artefactSource'
import { cannotAccessOf } from './shareSource'

type Ctx = { user?: { id: string } | null }

const CLIENT_ID_MAX = 100
export const SHARED_MEANWHILE = 'It was shared again at the same moment. Look at the preview again. Nothing was shared.'

type SnapshotReader = { conversationArtefact: { findFirst: typeof prisma.conversationArtefact.findFirst } }

/** The live snapshot an earlier share of this artefact made: not deleted, not removed. Never given to a client. */
async function liveSnapshotOf(db: SnapshotReader, conversationId: string, sourceId: string): Promise<{ id: string; contentId: string | null } | null> {
  return db.conversationArtefact.findFirst({
    where: { conversationId, sharedFromArtefactId: sourceId, deletedAt: null, removedAt: null },
    select: { id: true, contentId: true }, orderBy: { createdAt: 'desc' },
  })
}
const hex8 = () => randomBytes(4).toString('hex')

export const getArtefactSharePreview = async (args: GetArtefactSharePreviewArgs, context: Ctx): Promise<ArtefactSharePreview> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const ref = await requireConversationReader(args?.conversationId, userId)
  if (ref.home === 'TASK') throw new HttpError(404, ARTEFACT_SHARE_NOT_FOUND)
  return artefactPreviewOf(await artefactShareSourceFor(ref.id, args?.artefactId, userId), userId)
}

/** The snapshot a repeated client id already made: the id its message carries. */
function snapshotOf(body: string): string {
  const id = openJson<{ sharedArtefact?: unknown }>(body).sharedArtefact
  if (typeof id !== 'string') throw new HttpError(409, 'That id is taken by another message. Nothing was shared.')
  return id
}

export const shareConversationArtefact = (args: ShareConversationArtefactArgs, context: Ctx): Promise<ShareConversationArtefactResult> =>
  shareArtefactWith(args, context, conversationContentStore)

export async function shareArtefactWith(
  args: ShareConversationArtefactArgs, context: Ctx, store: ContentStore,
): Promise<ShareConversationArtefactResult> {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const ref = await requireConversationSpeaker(args?.conversationId, userId)
  if (ref.home === 'TASK') throw new HttpError(404, ARTEFACT_SHARE_NOT_FOUND)
  const clientMessageId = args?.clientMessageId
  if (typeof clientMessageId !== 'string' || clientMessageId === '' || clientMessageId.length > CLIENT_ID_MAX) {
    throw new HttpError(400, 'A share needs the id its client gave it. Nothing was shared.')
  }
  const stored = await prisma.conversationMessage.findUnique({
    where: { conversationId_clientMessageId: { conversationId: ref.id, clientMessageId } },
    select: { id: true, createdAt: true, authorId: true, body: true },
  })
  if (stored && stored.authorId !== userId) throw new HttpError(409, 'That id is taken by another message. Nothing was shared.')
  if (stored) return { messageId: stored.id, seq: stored.createdAt.getTime(), duplicate: true, artefactId: snapshotOf(stored.body) }

  const source = await artefactShareSourceFor(ref.id, args?.artefactId, userId, store)
  const preview = await artefactPreviewOf(source, userId)
  if (typeof args?.previewKey !== 'string' || args.previewKey !== preview.previewKey) throw new HttpError(409, PREVIEW_CHANGED)

  // Sharing again replaces the live snapshot of this artefact: its files are written new, as a publish does.
  const live = await liveSnapshotOf(prisma, ref.id, source.row.id)
  const at = new Date()
  const snapshotId = live?.id ?? makeArtefactId(at, hex8())
  const contentId = artefactContentId(snapshotId, hex8())
  const item = contentItem(ref.id, contentId)
  let written: Awaited<ReturnType<typeof postShareIn>> | { repeat: { id: string; createdAt: Date; body: string } }
  try {
    for (const f of source.bytes) await store.write(item, f.path, f.bytes)
    written = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${ref.id} FOR UPDATE`
      // Under the lock: the artefact still shows the set the preview listed, and the sharer is still in the conversation.
      const still = await tx.conversationArtefact.findFirst({
        where: { id: source.row.id, conversationId: ref.id, contentId: source.row.contentId, deletedAt: null, removedAt: null }, select: { id: true },
      })
      if (!still) throw new HttpError(409, PREVIEW_CHANGED)
      const member = await tx.conversationMember.findFirst({ where: { conversationId: ref.id, personId: userId }, select: { id: true } })
      if (!member) throw new HttpError(404, ARTEFACT_SHARE_NOT_FOUND)
      // And the preview still names everyone who cannot access it: adding a person takes this lock too.
      const cannotAccess = await cannotAccessOf(ref.id, source.places, userId)
      if (artefactPreviewKeyOf(source.row.id, source.row.contentId, source.from, cannotAccess) !== args.previewKey) throw new HttpError(409, PREVIEW_CHANGED)
      // The same client id, sent twice at once: the first one's share, and nothing more written.
      const repeat = await tx.conversationMessage.findUnique({
        where: { conversationId_clientMessageId: { conversationId: ref.id, clientMessageId } }, select: { id: true, createdAt: true, authorId: true, body: true },
      })
      if (repeat && repeat.authorId !== userId) throw new HttpError(409, 'That id is taken by another message. Nothing was shared.')
      if (repeat) return { repeat }
      // The live snapshot is still the one this share was written for: no other share made, replaced or deleted it meanwhile.
      const nowLive = await liveSnapshotOf(tx, ref.id, source.row.id)
      if ((nowLive?.id ?? null) !== (live?.id ?? null) || (nowLive?.contentId ?? null) !== (live?.contentId ?? null)) throw new HttpError(409, SHARED_MEANWHILE)
      const content = {
        title: source.row.title, kind: source.row.kind, entry: source.row.entry,
        // Made by no agent: the sharer made it, under their own name; where it came from stays on the record alone.
        madeByAgentId: null, madeInPlace: source.channelPlace, madeForUserId: userId,
        contentId, files: source.files as unknown as Prisma.InputJsonValue, publishedAt: at,
      }
      if (live) {
        const done = await tx.conversationArtefact.updateMany({
          where: { id: live.id, contentId: live.contentId, deletedAt: null, removedAt: null }, data: content,
        })
        if (done.count !== 1) throw new HttpError(409, SHARED_MEANWHILE)
      } else {
        await tx.conversationArtefact.create({
          data: {
            id: snapshotId, conversationId: ref.id, channelId: null, sourcePlaces: [], sharedFromArtefactId: source.row.id,
            // Drawn with its share message, never placed in the thread on its own.
            shownAfterSeq: null, firstShownAt: at, ...content,
          },
        })
      }
      return postShareIn(tx, { conversationId: ref.id, userId, clientMessageId, text: source.row.title, from: source.from, artefactId: snapshotId })
    })
  } catch (err) {
    await store.remove(item).catch(() => {})
    throw err
  }
  if ('repeat' in written) {
    await store.remove(item).catch(() => {})
    const { repeat } = written
    return { messageId: repeat.id, seq: repeat.createdAt.getTime(), duplicate: true, artefactId: snapshotOf(repeat.body) }
  }
  // The set it replaced, only once nothing names it.
  if (live?.contentId) await store.remove(contentItem(ref.id, live.contentId)).catch(() => {})
  emitArtefactChange(ref.id, snapshotId, live ? 'updated' : 'shown', at)
  conversationEvents.message(ref.id, written.message)
  return { messageId: written.message.id, seq: inTimeline(written.message).seq, duplicate: false, artefactId: snapshotId }
}
