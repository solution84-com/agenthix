/**
 * What a Share copies, and who may share it (the unit's collaboration spec, section 5; security rule 6): a message of
 * a place's channel, or of the sharer's own Private channel, that the sharer can read now, in a conversation they are a
 * member of and may speak in. Only a message's words cross: an agent's or a person's text, or a result card's title
 * and summary. Nothing else of the source is read into the share, so nothing else can cross with it: no link back, no
 * pictures or files, no comments, no picked skill, no number or time of it.
 *
 * A message the sharer cannot read, of another conversation, or of the main conversation is refused alike, as not
 * found, so the refusal says nothing of what is there.
 */
import { createHash } from 'node:crypto'
import { HttpError, prisma } from 'wasp/server'
import type { SharedFrom, SharePreview } from '@agenthix/core'
import { openJson } from '../sealing'
import { parsePlace } from '../sourcePlaces'
import { isPersonIn, maySeeRecord, peopleIn } from '../members/reading'
import { accessibleAmong } from '../members/placeAccess'
import { peopleByIds } from '../../server/identity/people'

export const SHARE_NOT_FOUND = 'That message was not found. Nothing was shared.'
export const NOT_A_MEMBER = 'Only people in this conversation share into it. Nothing was shared.'

/** The record's columns a Share reads: its label, its part, and its words. */
export type ShareRecord = {
  id: string
  conversationId: string
  role: string
  kind: string
  body: string
  sourcePlaces: string[]
  channelId: string | null
  withdrawn: boolean
}

export type ShareSource = {
  record: ShareRecord
  /** The words it shares, from the message alone. */
  text: string
  from: SharedFrom
  /** Every place someone must be able to access to read the source: its source places and its channel's. */
  places: string[]
  filesLeftOut: number
}

/** The words a message shares: an agent's or person's text, a result card's title and summary; null for anything else. */
export function wordsOf(kind: string, body: Record<string, unknown>): string | null {
  if (kind === 'TEXT') return typeof body.text === 'string' && body.text.trim() !== '' ? body.text : null
  if (kind === 'RESULT') {
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    const summary = typeof body.summary === 'string' ? body.summary.trim() : ''
    const words = [title, summary].filter(w => w !== '').join('\n\n')
    return words === '' ? null : words
  }
  return null
}

function filesOf(body: Record<string, unknown>): number {
  const attachments = Array.isArray(body.attachments) ? body.attachments.length : 0
  const shared = Array.isArray(body.shared) ? body.shared.length : 0
  return Math.max(attachments, shared)
}

/** The source of a Share, checked for this sharer now; refuses anything they may not share. */
export async function shareSourceFor(conversationId: string, messageId: unknown, userId: string): Promise<ShareSource> {
  if (!(await isPersonIn(conversationId, userId))) throw new HttpError(403, NOT_A_MEMBER)
  if (typeof messageId !== 'string' || messageId === '') throw new HttpError(404, SHARE_NOT_FOUND)
  const record = await prisma.conversationMessage.findFirst({
    where: { id: messageId, conversationId },
    select: { id: true, conversationId: true, role: true, kind: true, body: true, sourcePlaces: true, channelId: true, withdrawn: true },
  })
  if (!record || record.channelId === null || record.withdrawn || record.role === 'PLATFORM' && record.kind !== 'RESULT') {
    throw new HttpError(404, SHARE_NOT_FOUND)
  }
  if (!(await maySeeRecord(conversationId, record, userId))) throw new HttpError(404, SHARE_NOT_FOUND)
  const channel = await prisma.conversationChannel.findFirst({ where: { id: record.channelId, conversationId }, select: { place: true } })
  const place = channel ? parsePlace(channel.place) : null
  if (!channel || !place || place.kind === 'tasks') throw new HttpError(404, SHARE_NOT_FOUND)
  // A Private channel is shared only by its own person (it is readable by no one else, so this is the same check twice).
  if (place.kind === 'person' && place.id !== userId) throw new HttpError(404, SHARE_NOT_FOUND)
  const body = openJson<Record<string, unknown>>(record.body)
  const text = wordsOf(record.kind, body)
  if (text === null) throw new HttpError(404, SHARE_NOT_FOUND)
  let from: SharedFrom
  if (place.kind === 'person') from = { kind: 'own_space' }
  else {
    const project = await prisma.project.findUnique({ where: { id: place.id }, select: { name: true } })
    if (!project) throw new HttpError(404, SHARE_NOT_FOUND)
    from = { kind: 'project', name: project.name }
  }
  const places = [...new Set([...record.sourcePlaces, channel.place])].sort()
  return { record, text, from, places, filesLeftOut: filesOf(body) }
}

/** The other people of the conversation who cannot access every place the source needs, now, longest-standing first. */
export async function cannotAccessOf(conversationId: string, places: readonly string[], sharerId: string): Promise<string[]> {
  const out: string[] = []
  for (const personId of await peopleIn(conversationId)) {
    if (personId === sharerId) continue
    const accessible = await accessibleAmong(places, personId)
    if (!places.every(p => accessible.has(p))) out.push(personId)
  }
  return out
}

/**
 * The key a preview is shown with: what it said (the message, where it came from, who cannot access it). A share
 * made with a key that no longer matches is refused, so nobody shares to people the preview did not name.
 */
export function previewKeyOf(messageId: string, from: SharedFrom, cannotAccess: readonly string[]): string {
  return createHash('sha256').update(JSON.stringify({ messageId, from, cannotAccess: [...cannotAccess].sort() })).digest('hex').slice(0, 32)
}

export async function previewOf(source: ShareSource, sharerId: string): Promise<SharePreview> {
  const ids = await cannotAccessOf(source.record.conversationId, source.places, sharerId)
  const names = await peopleByIds(ids)
  return {
    text: source.text,
    from: source.from,
    cannotAccess: ids.map(personId => ({ personId, name: names.get(personId)?.name ?? 'Former member' })),
    filesLeftOut: source.filesLeftOut,
    previewKey: previewKeyOf(source.record.id, source.from, ids),
  }
}
