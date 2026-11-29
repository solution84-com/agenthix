/**
 * Reading a conversation's attachments (attachments spec section 5; security rules 2, 5 and 7): the list a reader
 * sees, and the link that opens or downloads one, through hq's relay on a ticket signed for that reader alone
 * (adr-0153). Both decided from the record: the person reads the conversation, and the attachment is one they see
 * (visibility.ts). A ticket is signed only for a live record whose file is still kept. Anything else is answered as
 * an attachment that does not exist.
 */
import { HttpError } from 'wasp/server'
import type { ConversationAttachment } from '@prisma/client'
import {
  chooseFileKind, fileTicketLink, needsFilesAddress, type AttachmentView, type FileFacts, type FileOpenAnswer, type ConversationFileRef, type GetAttachmentLinkArgs,
  type GetAttachmentLinkResult, type GetConversationAttachmentsArgs, type RelayAddress,
} from '@agenthix/core'
import { visibleAttachments, type VisibilityDeps } from './visibility'
import { toAttachmentView } from './records'

export const ATTACHMENT_NOT_FOUND = 'That photo or file was not found.'
export const RELAY_DOWN = "Can't be reached right now: HQ's relay isn't connected to HQ. Try again in a moment."

export interface ReadingDeps extends VisibilityDeps {
  /** Throws an HttpError unless the person reads the conversation. */
  requireReader(conversationId: string, userId: string): Promise<void>
  rows(conversationId: string, ids?: readonly string[]): Promise<ConversationAttachment[]>
}

export interface LinkDeps extends ReadingDeps {
  hqRelay(): Promise<{ id: string; address: RelayAddress } | null>
  /** Signs the ticket for exactly this file; throws `ConversationTicketRefused` when it is not there. */
  sign(ref: ConversationFileRef, person: string, download: boolean, relayId: string): Promise<{ token: string; expiresAt: number }>
}

export async function conversationAttachmentsWith(args: GetConversationAttachmentsArgs, userId: string, deps: ReadingDeps): Promise<AttachmentView[]> {
  const conversationId = typeof args?.conversationId === 'string' ? args.conversationId : ''
  await deps.requireReader(conversationId, userId)
  return (await visibleAttachments(await deps.rows(conversationId), userId, deps)).map(toAttachmentView)
}

/** The one attachment, if the person sees it; refused as not found otherwise. */
export async function seenAttachment(conversationId: unknown, attachmentId: unknown, userId: string, deps: ReadingDeps): Promise<ConversationAttachment> {
  if (typeof conversationId !== 'string' || typeof attachmentId !== 'string') throw new HttpError(404, ATTACHMENT_NOT_FOUND)
  await deps.requireReader(conversationId, userId)
  const [row] = await visibleAttachments(await deps.rows(conversationId, [attachmentId]), userId, deps)
  if (!row) throw new HttpError(404, ATTACHMENT_NOT_FOUND)
  return row
}

export async function attachmentLinkWith(args: GetAttachmentLinkArgs, userId: string, deps: LinkDeps): Promise<GetAttachmentLinkResult> {
  const row = await seenAttachment(args?.conversationId, args?.attachmentId, userId, deps)
  if (row.deletedAt || row.removedAt) throw new HttpError(404, ATTACHMENT_NOT_FOUND)
  const relay = await deps.hqRelay()
  if (!relay) throw new HttpError(503, RELAY_DOWN)
  const ref: ConversationFileRef = { space: 'conversation', conversation: row.conversationId, kind: 'attachment', item: row.id, path: row.name }
  let signed: { token: string; expiresAt: number }
  try {
    signed = await deps.sign(ref, userId, args?.download === true, relay.id)
  } catch (err) {
    const reason = (err as { reason?: string } | null)?.reason
    if (reason === 'no-relay') throw new HttpError(503, RELAY_DOWN)
    if (reason === 'no-record' || reason === 'not-found') throw new HttpError(404, ATTACHMENT_NOT_FOUND)
    throw err
  }
  return { url: fileTicketLink(relay.address, signed.token), expiresAt: signed.expiresAt }
}

/** How the frame names where an attachment is kept when hq's relay isn't answering. */
export const HQ_AS_SITE = 'HQ'

/**
 * An attachment opened in the file viewer: the same answer `openFile` gives for a place's file, its facts from the
 * record (kept exactly as sent), a download and a preview link, each on its own ticket for this reader.
 */
export async function openAttachmentWith(
  args: { conversationId?: unknown; attachmentId?: unknown }, userId: string, deps: LinkDeps & { hqRelayName(): string },
): Promise<FileOpenAnswer> {
  let row: ConversationAttachment
  try {
    row = await seenAttachment(args?.conversationId, args?.attachmentId, userId, deps)
  } catch (err) {
    if (err instanceof HttpError && err.statusCode === 404) return { state: 'not-found' }
    throw err
  }
  if (row.deletedAt || row.removedAt) return { state: 'not-found' }
  const relay = await deps.hqRelay()
  if (!relay) return { state: 'relay-unavailable', siteName: HQ_AS_SITE, relayName: deps.hqRelayName() }
  const choice = chooseFileKind(row.name, row.kind === 'file' && row.type !== 'application/pdf')
  const facts: FileFacts = {
    name: row.name, size: row.size, version: `sha256:${row.fingerprint.slice(0, 32)}`, contentType: row.type, kind: choice.kind,
    ...(choice.language ? { language: choice.language } : {}),
  }
  const ref: ConversationFileRef = { space: 'conversation', conversation: row.conversationId, kind: 'attachment', item: row.id, path: row.name }
  let download: { token: string; expiresAt: number }
  try {
    download = await deps.sign(ref, userId, true, relay.id)
    const downloadLink = fileTicketLink(relay.address, download.token)
    if (needsFilesAddress(choice.kind) && relay.address.door === 'bare-address') {
      return { state: 'no-files-address', facts, downloadLink, expiresAt: download.expiresAt }
    }
    const preview = await deps.sign(ref, userId, false, relay.id)
    return {
      state: 'ready', facts, downloadLink, previewLink: fileTicketLink(relay.address, preview.token),
      expiresAt: Math.min(download.expiresAt, preview.expiresAt),
    }
  } catch (err) {
    const reason = (err as { reason?: string } | null)?.reason
    if (reason === 'no-relay') return { state: 'relay-unavailable', siteName: HQ_AS_SITE, relayName: deps.hqRelayName() }
    if (reason === 'no-record' || reason === 'not-found') return { state: 'not-found' }
    throw err
  }
}

/** The `isLive` a conversation ticket needs (relays/conversationTickets.ts): a record that is there and not cleared. */
export function attachmentIsLive(row: Pick<ConversationAttachment, 'messageId' | 'deletedAt' | 'removedAt'> | null): boolean {
  return !!row && row.deletedAt === null && row.removedAt === null
}
