/**
 * Adding a photo or file to a message (attachments spec section 4; adr-0203): what one upload does once its bytes are
 * in hand. Who asks is checked first, then the bytes; the file is written into hq's conversation store with an
 * exclusive create, then its record, with no message yet. A failure at any step leaves nothing shown: no record
 * without its file, and a file whose record could not be written is removed (the daily sweep takes what that misses).
 *
 * - **Who may add one:** someone who may speak in the conversation; in a place's channel, someone who may also read
 *   that place. Not someone who may work in the place: the file does not go into the place's files.
 * - **What it is** is read from the bytes (`sniffSharedContent`), never from the name or the browser's type; the name is
 *   cleaned to one plain segment ending in the extension its content gives it (`cleanSharedName`). Anything but the
 *   listed kinds, an empty file and a file over 10 MB are refused. A seventh on one message is refused when the
 *   message is admitted; here only a person's unsent uploads in one conversation are bounded (`UNSENT_MAX`), so a
 *   failed send or a tray emptied by a reload never locks them out of adding more. The bound is counted again with the
 *   record, under a lock, so uploads made together hold it too; the file of one refused then is removed.
 */
import { createHash, randomBytes } from 'node:crypto'
import { HttpError } from 'wasp/server'
import {
  SHARED_FILES_PER_MESSAGE, SHARED_FILE_MAX_BYTES, SHARED_KINDS_WORDS, attachmentIdAt, cleanSharedName,
  sniffSharedContent, type AttachmentView, type SharedFileKind,
} from '@agenthix/core'
import type { ConversationItem } from '../../storage/conversationStore'

export const NOTHING_ADDED = 'Nothing was added.'
const MAX_MB = SHARED_FILE_MAX_BYTES / (1024 * 1024)

export const TOO_LARGE = `A photo or file can be up to ${MAX_MB} MB. ${NOTHING_ADDED}`

/** The most uploads one person may have waiting for a message in one conversation; each goes after a day unsent. */
export const UNSENT_MAX = SHARED_FILES_PER_MESSAGE * 4

export type NewAttachment = {
  id: string; conversationId: string; sourcePlace: string | null; name: string; kind: SharedFileKind; type: string
  size: number; fingerprint: string; addedById: string; addedAt: Date
}

export interface AddAttachmentDeps {
  /** Throws an HttpError unless the person may speak in the conversation. */
  requireSpeaker(conversationId: string, userId: string): Promise<void>
  /** Throws an HttpError unless the conversation has a channel for `place` and the person may read that place. */
  requireChannelReader(conversationId: string, place: string, userId: string): Promise<void>
  /** How many attachments the person added here that no message carries yet. */
  unsentCount(conversationId: string, userId: string, sourcePlace: string | null): Promise<number>
  write(item: ConversationItem, name: string, bytes: Uint8Array): Promise<void>
  remove(item: ConversationItem): Promise<void>
  /** Writes the record, counting the person's unsent uploads again under a lock; null when they already have `unsentMax`. */
  record(row: NewAttachment, unsentMax: number): Promise<AttachmentView | null>
  now(): Date
  random(): string
}

export type AddAttachmentInput = { conversationId: unknown; channel?: unknown; name: unknown; bytes: Buffer }

export async function addAttachmentWith(input: AddAttachmentInput, userId: string, deps: AddAttachmentDeps): Promise<AttachmentView> {
  if (typeof input.conversationId !== 'string' || input.conversationId === '') throw new HttpError(404, 'Conversation not found')
  const conversationId = input.conversationId
  await deps.requireSpeaker(conversationId, userId)
  const sourcePlace = typeof input.channel === 'string' && input.channel !== '' ? input.channel : null
  if (sourcePlace) await deps.requireChannelReader(conversationId, sourcePlace, userId)

  const raw = typeof input.name === 'string' ? input.name : ''
  const shown = raw ? `"${raw.slice(0, 80)}"` : 'The file'
  const { bytes } = input
  if (bytes.length > SHARED_FILE_MAX_BYTES) throw new HttpError(413, TOO_LARGE)
  if (bytes.length === 0) throw new HttpError(400, `That file is empty. ${NOTHING_ADDED}`)
  const content = sniffSharedContent(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length), raw)
  if (!content) throw new HttpError(400, `HQ keeps ${SHARED_KINDS_WORDS.replace(/^Photos/, 'photos')}. ${shown} is none of these, so it wasn't added.`)
  const full = () => new HttpError(429, `You have ${UNSENT_MAX} photos and files here waiting to be sent. Send a message with some of them first. ${shown} wasn't added.`)
  // Counted first so a full tray is refused before the bytes are written, and again with the record (`record`).
  if ((await deps.unsentCount(conversationId, userId, sourcePlace)) >= UNSENT_MAX) throw full()
  const name = cleanSharedName(raw, content)
  const addedAt = deps.now()
  const id = attachmentIdAt(addedAt, deps.random())
  const item: ConversationItem = { conversationId, kind: 'attachment', itemId: id }

  try {
    await deps.write(item, name, bytes)
  } catch {
    throw new HttpError(500, `HQ couldn't keep ${shown}. Try again. ${NOTHING_ADDED}`)
  }
  let recorded: AttachmentView | null
  try {
    recorded = await deps.record({
      id, conversationId, sourcePlace, name, kind: content.kind, type: content.mime, size: bytes.length,
      fingerprint: createHash('sha256').update(bytes).digest('hex'), addedById: userId, addedAt,
    }, UNSENT_MAX)
  } catch (err) {
    await deps.remove(item).catch(() => {})
    // The conversation went while the file was written: told as any conversation that is not there.
    if (err instanceof HttpError) throw err
    throw new HttpError(500, `HQ couldn't keep ${shown}. Try again. ${NOTHING_ADDED}`)
  }
  if (recorded) return recorded
  // Others added at the same moment filled the tray first.
  await deps.remove(item).catch(() => {})
  throw full()
}

export const randomIdPart = (): string => randomBytes(4).toString('hex')
