/**
 * Copying an attachment into a place (attachments spec sections 6 and 7; the unit's rule R3; security rules 6, 8 and
 * 11). The copy is an ordinary file of the place from then on; the attachment stays in the conversation.
 *
 * - **Copy to…** is a person's act: they see the attachment, may work in the destination, and the destination follows
 *   R3 — for one added in a place's channel, that place only; for one with no source place, any place they may write.
 * - **`attachment_copy(id, to)`** is a worker's: hq takes the conversation, the place and the person from the calling
 *   run. It reaches only a sent, live attachment of that conversation whose source place is none or the worker's own
 *   place; any other id is answered exactly as an unknown id. `to` is a folder in the worker's own place.
 *
 * The bytes are read from hq's conversation store and written by the destination site's checked write, keeping the
 * attachment's name; a taken name is numbered, never overwritten.
 */
import { HttpError } from 'wasp/server'
import { copyInPathProblem, type LocationRef, type LocationUploadFileResult } from '@agenthix/core'
import type { ConversationAttachment } from '@prisma/client'

/** A place value (`project:<id>`, `person:<id>`) as the location of its own files, and back. */
export function placeOfLocation(loc: Pick<LocationRef, 'ownerType' | 'ownerId'>): string {
  return loc.ownerType === 'user' ? `person:${loc.ownerId}` : `project:${loc.ownerId}`
}

export const UNKNOWN_ATTACHMENT = 'No attachment of this conversation has that id.'

/** Why a destination is refused under R3, naming where the attachment came from; null when it may go there. */
export function copyRefusal(sourcePlace: string | null, destination: string, sourceName: string): string | null {
  if (sourcePlace === null || sourcePlace === destination) return null
  return `This came from ${sourceName}; copy it there, or share it first.`
}

/** A folder inside a location as a person or an agent gave it: `''` for its top, else a plain relative path. */
export function folderProblem(folder: string): string | null {
  return folder === '' ? null : copyInPathProblem(folder)
}

/**
 * `to` as `attachment_copy` takes it, relative to the agent's place's root: `files/…`, `tasks/<task id>/…` or
 * `workspaces/<workspace id>/…`. Null when it is none of these: absolute, with `..`, empty, or any other root.
 */
export function destinationOf(place: Pick<LocationRef, 'ownerType' | 'ownerId'>, to: unknown): { loc: LocationRef; folder: string } | null {
  if (typeof to !== 'string') return null
  const trimmed = to.endsWith('/') ? to.slice(0, -1) : to
  if (copyInPathProblem(trimmed) !== null) return null
  const [root, ...rest] = trimmed.split('/')
  const base = { ownerType: place.ownerType, ownerId: place.ownerId, workspaceId: null, taskId: null }
  if (root === 'files') return { loc: base, folder: rest.join('/') }
  if ((root === 'tasks' || root === 'workspaces') && rest.length >= 1) {
    const [id, ...inside] = rest
    return { loc: root === 'tasks' ? { ...base, taskId: id } : { ...base, workspaceId: id }, folder: inside.join('/') }
  }
  return null
}

export interface CopyDeps {
  /** The attachment's bytes from hq's store; null when its file is not there. */
  bytes(row: ConversationAttachment): Promise<Buffer | null>
  /** Throws an HttpError unless the person may work in the location. */
  mayWork(loc: LocationRef, userId: string): Promise<void>
  write(loc: LocationRef, folder: string, name: string, bytes: Buffer): Promise<LocationUploadFileResult>
  placeName(place: string): Promise<string>
}

/** Copies a live attachment, already found and seen by the caller, to `folder` of `loc` for `userId`. */
export async function copyAttachment(
  row: ConversationAttachment, dest: { loc: LocationRef; folder: string }, userId: string, deps: CopyDeps,
): Promise<LocationUploadFileResult> {
  if (row.deletedAt || row.removedAt) throw new HttpError(404, UNKNOWN_ATTACHMENT)
  const refused = copyRefusal(row.sourcePlace, placeOfLocation(dest.loc), row.sourcePlace ? await deps.placeName(row.sourcePlace) : '')
  if (refused) throw new HttpError(403, refused)
  const problem = folderProblem(dest.folder)
  if (problem) throw new HttpError(400, `That folder can't be used: ${problem}. Nothing was copied.`)
  await deps.mayWork(dest.loc, userId)
  const bytes = await deps.bytes(row)
  if (!bytes) throw new HttpError(404, `${row.name} can't be read from HQ's store. Nothing was copied.`)
  return deps.write(dest.loc, dest.folder, row.name, bytes)
}
