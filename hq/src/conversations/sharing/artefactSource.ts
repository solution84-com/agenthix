/**
 * What sharing an artefact copies, and who may share it (the unit's artefacts spec, section 9; collaboration security
 * rule 6; artefacts security rule 11): an artefact of a place's channel, or of the sharer's own Private channel, that
 * the sharer sees now (its channel and every one of its source places), shown and not deleted, in a conversation they
 * are a member of. Its files are read whole from hq's store, each checked against the hash its record keeps, and held
 * to the limits a publish is held to: a share copies every file or none.
 *
 * Anything the sharer may not share, an artefact of another conversation or of the main conversation included, is
 * refused alike, as not found, so the refusal says nothing of what is there.
 */
import { createHash } from 'node:crypto'
import { HttpError, prisma } from 'wasp/server'
import {
  copyInListRefusal, isConversationItemPath, type ArtefactFile, type ArtefactSharePreview, type SharedFrom,
} from '@agenthix/core'
import { parsePlace } from '../sourcePlaces'
import { isPersonIn } from '../members/reading'
import { peopleByIds } from '../../server/identity/people'
import { seesArtefact } from '../../artefacts/access'
import { findArtefact, type ArtefactRow } from '../../artefacts/rows'
import { conversationContentStore, filesOf, readPublished, type ContentStore } from '../../artefacts/content'
import { cannotAccessOf, NOT_A_MEMBER } from './shareSource'

export const ARTEFACT_SHARE_NOT_FOUND = 'That artefact was not found. Nothing was shared.'
export const ARTEFACT_FILES_MISSING = "This artefact's files are missing from HQ's store. Nothing was shared."

export type ArtefactShareSource = {
  row: ArtefactRow & { contentId: string }
  /** The channel's place: where it came from, kept on the snapshot's record and never shown to a client. */
  channelPlace: string
  from: SharedFrom
  files: ArtefactFile[]
  /** Every published file's bytes, checked against its record. */
  bytes: { path: string; bytes: Uint8Array }[]
  /** Every place someone must be able to access to see the artefact: its source places and its channel's. */
  places: string[]
}

/** The source of an artefact's share, checked for this sharer now; refuses anything they may not share. */
export async function artefactShareSourceFor(
  conversationId: string, artefactId: unknown, userId: string, store: ContentStore = conversationContentStore,
): Promise<ArtefactShareSource> {
  if (!(await isPersonIn(conversationId, userId))) throw new HttpError(403, NOT_A_MEMBER)
  const row = await findArtefact(artefactId)
  if (!row || row.conversationId !== conversationId || row.channelId === null) throw new HttpError(404, ARTEFACT_SHARE_NOT_FOUND)
  if (!row.contentId || row.deletedAt || row.removedAt) throw new HttpError(404, ARTEFACT_SHARE_NOT_FOUND)
  if (!(await seesArtefact(row, userId))) throw new HttpError(404, ARTEFACT_SHARE_NOT_FOUND)
  const channel = await prisma.conversationChannel.findFirst({ where: { id: row.channelId, conversationId }, select: { place: true } })
  const place = channel ? parsePlace(channel.place) : null
  if (!channel || !place || place.kind === 'tasks') throw new HttpError(404, ARTEFACT_SHARE_NOT_FOUND)
  // A Private channel is shared only by its own person (no one else reads it, so this is the same check twice).
  if (place.kind === 'person' && place.id !== userId) throw new HttpError(404, ARTEFACT_SHARE_NOT_FOUND)
  let from: SharedFrom
  if (place.kind === 'person') from = { kind: 'own_space' }
  else {
    const project = await prisma.project.findUnique({ where: { id: place.id }, select: { name: true } })
    if (!project) throw new HttpError(404, ARTEFACT_SHARE_NOT_FOUND)
    from = { kind: 'project', name: project.name }
  }

  const files = filesOf(row.files)
  if (files.length === 0) throw new HttpError(409, ARTEFACT_FILES_MISSING)
  // The limits every publish is held to, again: a snapshot is a new set of files in hq's store.
  const refusal = copyInListRefusal(files.map(f => ({ path: f.path, size: f.size })))
  if (refusal) throw new HttpError(409, `${refusal.entry ? `${refusal.entry}: ` : ''}${refusal.detail}. Nothing was shared.`)
  const bad = files.find(f => !isConversationItemPath(f.path))
  if (bad) throw new HttpError(409, `${bad.path}: not a path an artefact can hold. Nothing was shared.`)
  const bytes = await readPublished(store, conversationId, row.contentId, files)
  if (!bytes) throw new HttpError(409, ARTEFACT_FILES_MISSING)

  const places = [...new Set([...row.sourcePlaces, channel.place])].sort()
  return { row: row as ArtefactShareSource['row'], channelPlace: channel.place, from, files, bytes, places }
}

const TEXT_FILE = /\.(html?|css|m?js|svg|json|md|txt|xml)$/i

/**
 * The files of a page artefact that the page does not show: no other text file of it names them, by path or by name.
 * Its entry is what the viewer opens, so it is always shown. Only a page loads other files; for any other kind, none.
 */
export function notShownOf(kind: string, entry: string, bytes: readonly { path: string; bytes: Uint8Array }[]): string[] {
  if (kind !== 'page') return []
  const texts = bytes.filter(f => TEXT_FILE.test(f.path)).map(f => ({ path: f.path, text: new TextDecoder().decode(f.bytes) }))
  return bytes.map(f => f.path).filter(path => {
    if (path === entry) return false
    const name = path.split('/').pop() ?? path
    return !texts.some(t => t.path !== path && (t.text.includes(path) || t.text.includes(name)))
  })
}

/**
 * The key a preview is shown with: what it said (the artefact and the published set it shows, where it came from, who
 * cannot access it). A share made with a key that no longer matches is refused: nobody shares files the preview did
 * not list, or to people it did not name.
 */
export function artefactPreviewKeyOf(artefactId: string, contentId: string, from: SharedFrom, cannotAccess: readonly string[]): string {
  return createHash('sha256')
    .update(JSON.stringify({ artefactId, contentId, from, cannotAccess: [...cannotAccess].sort() }))
    .digest('hex').slice(0, 32)
}

export async function artefactPreviewOf(source: ArtefactShareSource, sharerId: string): Promise<ArtefactSharePreview> {
  const ids = await cannotAccessOf(source.row.conversationId, source.places, sharerId)
  const names = await peopleByIds(ids)
  return {
    title: source.row.title,
    kind: source.row.kind,
    updatedAt: source.row.publishedAt?.toISOString() ?? null,
    madeByAgentId: source.row.madeByAgentId,
    from: source.from,
    files: source.files.map(f => ({ path: f.path, size: f.size })),
    notShown: notShownOf(source.row.kind, source.row.entry, source.bytes),
    cannotAccess: ids.map(personId => ({ personId, name: names.get(personId)?.name ?? 'Former member' })),
    previewKey: artefactPreviewKeyOf(source.row.id, source.row.contentId, source.from, ids),
  }
}
