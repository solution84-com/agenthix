/**
 * A person's photos and files as the lead reads them (attachments spec section 6): the words name each attachment by
 * id and name, so the agent can ask for it (`attachment_copy`) whatever the model sees; the pictures themselves go
 * beside the words only when the turn gives them (`coordinator/turnPictures.ts`), read from hq's store by the record.
 *
 * A message stores its attachments' ids and, in the same order, their earlier shape (name, kind, type, size) written
 * from the records when it was admitted; records never change, so the words are read from there. A message from
 * before attachments, naming files of the place's shared folder, gives no pictures and is named as it was.
 */
import { attachmentRefsOf, sharedFilesOf, sharedReference, type SharedFile } from '@agenthix/core'
import type { LeadMessage, LeadShared } from '../contract'

export type NamedAttachment = { id: string; name: string; kind: SharedFile['kind'] }

export function attachmentNote(files: readonly NamedAttachment[]): string {
  const named = files.map(f => `attachment ${f.id}: ${f.name}, ${f.kind === 'image' ? 'a picture' : 'a file'}`)
  return `[Added to this message: ${named.join('; ')}]`
}

function legacyNote(files: readonly SharedFile[]): string {
  const named = files.map(f => `${sharedReference(f.name)}${f.kind === 'image' ? ' (a picture)' : ''}`)
  return `[Shared with this message, in the place's files: ${named.join(', ')}]`
}

/** A stored message body's attachments, by id with their names, in order; none for a body without ids. */
export function attachmentsOfBody(body: { attachments?: unknown; shared?: unknown }): NamedAttachment[] {
  const refs = attachmentRefsOf(body.attachments)
  if (refs.length === 0) return []
  const shapes = Array.isArray(body.shared) ? sharedFilesOf(body.shared) : []
  if (shapes.length !== refs.length) return []
  return refs.map((r, i) => ({ id: r.id, name: shapes[i].name, kind: shapes[i].kind }))
}

/** The person's words with the note of what they added, and the entries a turn reads the pictures from. */
export function withShared(said: string, messageId: string, body: { attachments?: unknown; shared?: unknown }): { content: string; shared?: LeadShared[] } {
  const attachments = attachmentsOfBody(body)
  if (attachments.length > 0) {
    const note = attachmentNote(attachments)
    return {
      content: said.trim() ? `${said}\n\n${note}` : note,
      shared: attachments.map(a => ({ messageId, name: a.name, kind: a.kind, attachmentId: a.id })),
    }
  }
  const legacy = body.attachments === undefined ? sharedFilesOf(body.shared) : []
  if (legacy.length === 0) return { content: said }
  const note = legacyNote(legacy)
  return { content: said.trim() ? `${said}\n\n${note}` : note }
}

/** One side's run of messages joined into one, keeping every message's shared files. */
export function joinLead(last: LeadMessage, next: LeadMessage): LeadMessage {
  const content = `${(last as { content: string }).content}\n\n${(next as { content: string }).content}`
  if (last.role !== 'user' || next.role !== 'user') return { ...last, content } as LeadMessage
  const shared = [...(last.shared ?? []), ...(next.shared ?? [])]
  return { ...last, content, ...(shared.length > 0 && { shared }) }
}
