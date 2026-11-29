/**
 * A conversation's attachments (adr-0203; the unit's attachments spec): a photo or file a person adds to a message is
 * the conversation's, a record in hq and a file in hq's conversation store, `attachments/<id>/<name>`, kept exactly as
 * sent. The message names it by id; its name, kind, type and size are its record's.
 *
 * What may be added, and how a name is cleaned, are `storage/sharedFiles.ts`'s checks (`sniffSharedContent`,
 * `cleanSharedName`), which the message box has always used: the kinds, the 10 MB and the six per message are today's.
 */
import type { ToolArea } from '../harness/toolAreas.js'
import type { WorkflowToolArg } from '../workflows/agentTools.js'
import type { SharedFileKind } from '../storage/sharedFiles.js'

/**
 * An attachment's id, minted by hq: the time it was added (UTC, to the millisecond) and a random part, so a listing of
 * the store sorts by time. `20261124T101200456Z-3f2e1d0c`. A store id (`isConversationStoreId`) as well.
 */
const ATTACHMENT_ID = /^\d{8}T\d{9}Z-[0-9a-f]{8}$/

export function isAttachmentId(v: unknown): v is string {
  return typeof v === 'string' && ATTACHMENT_ID.test(v)
}

/** The id for an attachment added at `at`, with `random` (eight hex digits) as its random part. */
export function attachmentIdAt(at: Date, random: string): string {
  if (!/^[0-9a-f]{8}$/.test(random)) throw new Error('An attachment id needs eight hex digits')
  const iso = at.toISOString() // 2026-11-24T10:12:00.456Z
  const stamp = `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}${iso.slice(20, 23)}Z`
  return `${stamp}-${random}`
}

/** How a person's message names one of its attachments. */
export type AttachmentRef = { id: string }

/** A stored message's attachment ids, each checked, at most `max`; anything that is not one is left out. */
export function attachmentRefsOf(value: unknown, max = 6): AttachmentRef[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.flatMap((v: unknown): AttachmentRef[] => {
    const id = (v as { id?: unknown } | null)?.id
    if (!isAttachmentId(id) || seen.has(id)) return []
    seen.add(id)
    return [{ id }]
  }).slice(0, max)
}

/**
 * An attachment as a reader sees it, from its record. `addedBy` is null for someone erased from the organisation
 * ("added by a former member"); `removed` when the organisation's retention setting removed its file; `messageId`
 * null while its message is not sent, which only its adder sees.
 */
export type AttachmentView = {
  id: string
  conversationId: string
  name: string
  kind: SharedFileKind
  /** The type read from its bytes. */
  type: string
  size: number
  addedBy: string | null
  addedAt: string
  messageId: string | null
  removed: boolean
}

/**
 * Where the browser streams one photo or file of the message box, as the request's body (not a data URL): `POST`
 * with `conversationId`, `name` and, in a place's channel, `channel` in the query. Answers `AttachmentView` as JSON.
 */
export const ATTACHMENT_UPLOAD_PATH = '/api/conversations/attachments'

/**
 * Where the browser streams one file into a folder of a place (the file manager's Upload, adr-0204): `POST` with
 * `ownerType`, `ownerId`, optional `workspaceId` or `taskId`, `folder` (inside that location, empty for its top) and
 * `name` in the query. Answers `PlaceUploadResult` as JSON.
 */
export const PLACE_UPLOAD_PATH = '/api/files/upload'

/** The largest file Upload takes into a place: today's task attachments' limit, any type. */
export const PLACE_UPLOAD_MAX_BYTES = 10 * 1024 * 1024

/** What an upload into a place answers: the name it was written under (a taken name is numbered) and its path in the location. */
export type PlaceUploadResult = { name: string; path: string }

/**
 * Why `name` may not be the name of a file uploaded into a place; null when it may. One plain segment, as a task
 * attachment's name had to be: refused, never rewritten, so the file keeps the name its person gave it.
 */
export function placeFileNameProblem(name: unknown): string | null {
  if (typeof name !== 'string' || name.length === 0) return 'A file name is required'
  if (name === '.' || name === '..') return 'A file name cannot be "." or ".."'
  if (/[/\\]/.test(name)) return 'A file name cannot contain "/" or "\\"'
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return 'A file name cannot contain control characters'
  if (name.normalize('NFC') !== name) return 'A file name must be in its composed form'
  if (new TextEncoder().encode(name).length > 255) return 'A file name cannot be longer than 255 bytes'
  return null
}

/** The name for the `n`th file of one name (from 2), before its extension if it has one: `shot (2).png`, `notes (2)`. */
export function numberedFileName(name: string, n: number): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`
}

export const ATTACHMENT_COPY_TOOL = 'attachment_copy'

export type AttachmentToolDeclaration = {
  name: typeof ATTACHMENT_COPY_TOOL
  area: ToolArea
  description: string
  args: Record<string, WorkflowToolArg>
  runIdFromCaller: true
}

/**
 * `attachment_copy(id, to)`: the agent's only tool on an attachment (attachments spec section 6). It copies one into a
 * folder of the agent's own place, keeping its name; nothing changes or deletes one. hq takes the conversation, the
 * place and the person from the calling run, never from an argument.
 */
export const ATTACHMENT_COPY_DECLARATION: AttachmentToolDeclaration = {
  name: ATTACHMENT_COPY_TOOL,
  area: 'conversation',
  description:
    'Copy a photo or file a person added to the conversation (named "attachment <id>: <name>") into a folder of your ' +
    'own place, when you need to work on it with your own tools. The copy keeps the file\'s name; a name already ' +
    'there gets a number, never an overwrite. The copy is the place\'s file from then on, read by everyone in it. ' +
    'Answers the copy\'s path.',
  args: {
    id: { type: 'string', maxLength: 64, description: 'The attachment\'s id, as the conversation names it, such as 20261124T101200456Z-3f2e1d0c' },
    to: {
      type: 'string', maxLength: 1024,
      description: 'The folder to copy it into, relative to your place\'s root: files/…, tasks/<task id>/… or workspaces/<workspace id>/…, such as files/reports',
    },
  },
  runIdFromCaller: true,
}

/** What `attachment_copy` answers. */
export type AttachmentCopyResult = { copied: true; name: string; path: string }
