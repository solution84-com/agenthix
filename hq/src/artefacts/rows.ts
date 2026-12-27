/**
 * The artefact record (`ConversationArtefact`): how hq reads it, how a screen is shown it, and what hq tells the
 * conversation's open screens when it changes. The record is the truth: nothing is listed, opened or ticketed from the
 * store alone.
 */
import { prisma } from 'wasp/server'
import {
  CONVERSATION_SOCKET, isArtefactKind, type ArtefactFile, type ArtefactKind, type ConversationArtefactEvent,
} from '@agenthix/core'
import { sendToConversationRoom } from '../conversations/coordinator/events'
import { filesOf } from './content'
import { copyPlacesOf } from './scope'

export const ARTEFACT_SELECT = {
  id: true, conversationId: true, channelId: true, sourcePlaces: true, title: true, kind: true, entry: true,
  madeByAgentId: true, madeInPlace: true, madeForUserId: true, contentId: true, files: true, shownAfterSeq: true,
  firstShownAt: true, publishedAt: true, deletedAt: true, removedAt: true, createdAt: true,
} as const

export type ArtefactRow = {
  id: string
  conversationId: string
  channelId: string | null
  sourcePlaces: string[]
  title: string
  kind: string
  entry: string
  madeByAgentId: string | null
  madeInPlace: string
  madeForUserId: string | null
  contentId: string | null
  files: unknown
  shownAfterSeq: number | null
  firstShownAt: Date | null
  publishedAt: Date | null
  deletedAt: Date | null
  removedAt: Date | null
  createdAt: Date
}

export function findArtefact(id: unknown): Promise<ArtefactRow | null> {
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return Promise.resolve(null)
  return prisma.conversationArtefact.findUnique({ where: { id }, select: ARTEFACT_SELECT })
}

/**
 * An artefact as a screen is shown it (lane 5c's card, list and full-screen view). `state` says what can be done:
 * `shown` opens; `draft` has been made but not yet published (no card); `deleted` is in Recently deleted; `removed`
 * was cleared under the retention setting; `missing` is a published record whose files are not in the store.
 */
export type ArtefactView = {
  id: string
  conversationId: string
  channelId: string | null
  title: string
  kind: ArtefactKind
  entry: string
  /** The published files: paths and sizes (the ⋯ menu's *Files (n)*). */
  files: { path: string; size: number }[]
  state: 'shown' | 'draft' | 'deleted' | 'removed'
  madeByAgentId: string | null
  /** The part's message number its card follows, so the card sits in the timeline where it was first shown. */
  shownAfterSeq: number | null
  firstShownAt: string | null
  updatedAt: string | null
  deletedAt: string | null
  /** When Recently deleted removes it for good. */
  goneAt: string | null
  /** Where Copy to… may copy it: any place the person may write, its one source place, or nowhere (share it first). */
  copyTo: { any: true } | { only: string } | { none: string[] }
}

/** What a view needs to open an artefact and frame it, a conversation's or a place's own (placeArtefacts/). */
export type FramedArtefact = Pick<ArtefactView, 'id' | 'title' | 'kind' | 'entry' | 'files' | 'updatedAt'> & {
  /** Each file's SHA-256 by path, where an open page is handed only the data files that changed (core's `pageChange.ts`). */
  hashes?: Record<string, string>
}

export const RECENTLY_DELETED_MS = 30 * 24 * 60 * 60 * 1000

export function viewOf(row: ArtefactRow): ArtefactView {
  const state = row.removedAt ? 'removed' : row.deletedAt ? 'deleted' : row.contentId ? 'shown' : 'draft'
  const copy = copyPlacesOf(row)
  return {
    id: row.id, conversationId: row.conversationId, channelId: row.channelId, title: row.title,
    kind: isArtefactKind(row.kind) ? row.kind : 'other', entry: row.entry,
    files: filesOf(row.files).map((f: ArtefactFile) => ({ path: f.path, size: f.size })),
    state, madeByAgentId: row.madeByAgentId, shownAfterSeq: row.shownAfterSeq,
    firstShownAt: row.firstShownAt?.toISOString() ?? null, updatedAt: row.publishedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    goneAt: row.deletedAt ? new Date(row.deletedAt.getTime() + RECENTLY_DELETED_MS).toISOString() : null,
    copyTo: 'none' in copy ? { none: [...copy.none] } : copy,
  }
}

/** Last updated first (the conversation's list, artefacts spec section 5 item 7). */
export const byLastUpdated = (a: ArtefactView, b: ArtefactView): number =>
  (b.updatedAt ?? b.deletedAt ?? '').localeCompare(a.updatedAt ?? a.deletedAt ?? '') || b.id.localeCompare(a.id)

/** Tells the conversation's open screens; the event carries ids and a time only (core's `ConversationArtefactEvent`). */
export function emitArtefactChange(conversationId: string, artefactId: string, change: ConversationArtefactEvent['change'], at: Date = new Date()): void {
  const event: ConversationArtefactEvent = { conversationId, artefactId, change, at: at.toISOString() }
  // Only to those who may see the artefact (the one rule): its id is no sign to anyone else that it exists.
  sendToConversationRoom(conversationId, CONVERSATION_SOCKET.artefact, event, { artefact: artefactId })
}
