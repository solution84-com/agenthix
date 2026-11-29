/**
 * A comment (adr-0205; the unit's comments spec and its record file): a thread on one part of a file or an artefact,
 * a record hq owns. What hq, the site and the screens agree on about one: its id, what it is on and the one key that
 * names that, its caps, and the states.
 *
 * - **The id** is the time it was made, then a random part (`20261124T091502114Z-a1b2c3d4`), as an artefact's is.
 * - **What it is on** is named by what it is, never by a site path alone: a place's file by its location and its path
 *   there, an artefact's file by the artefact's id and the file's path in it, an attachment by its id.
 *   `commentFileKey` spells each one way only, so two spellings of one file never make two sets of comments.
 */
import type { LocationRef } from '../storage/locationRef.js'
import { isArtefactId } from '../artefacts/artefactRecord.js'
import { isAttachmentId } from '../files/attachments.js'

const COMMENT_ID = /^\d{8}T\d{9}Z-[0-9a-f]{8}$/

const pad = (n: number, width: number) => String(n).padStart(width, '0')

/** A new comment's (or reply's) id, from the time it is made and eight random hex digits. */
export function makeCommentId(at: Date, randomHex: string): string {
  if (!/^[0-9a-f]{8}$/.test(randomHex)) throw new Error('A comment id needs eight random hex digits')
  const stamp = `${at.getUTCFullYear()}${pad(at.getUTCMonth() + 1, 2)}${pad(at.getUTCDate(), 2)}T` +
    `${pad(at.getUTCHours(), 2)}${pad(at.getUTCMinutes(), 2)}${pad(at.getUTCSeconds(), 2)}${pad(at.getUTCMilliseconds(), 3)}Z`
  return `${stamp}-${randomHex}`
}

export function isCommentId(v: unknown): v is string {
  return typeof v === 'string' && COMMENT_ID.test(v)
}

/**
 * The caps (comments record file), set once here as defaults the architecture may tune, and enforced by hq on every
 * write. A quote longer than `quote` is cut and marked as cut.
 */
export const COMMENT_CAPS = {
  /** A person's words, or a person's reply. */
  words: 2000,
  /** An agent's reply. */
  agentReply: 500,
  /** The quoted text of a part. */
  quote: 1000,
  repliesPerThread: 100,
  openPerFile: 500,
  perMessage: 30,
  /** The replies a turn is given of one thread; `comments_list` gives the rest. */
  repliesInTurn: 20,
} as const

/** A resolved comment, and one whose place's file stayed missing, is removed this long after. */
export const COMMENT_CLEARED_AFTER_MS = 30 * 24 * 60 * 60 * 1000

export const COMMENT_STATES = ['open', 'resolved'] as const
export type CommentState = (typeof COMMENT_STATES)[number]

/**
 * A place's location as a comment names it: `LocationRef`'s fields, written as a type rather than that interface so it
 * crosses Wasp's operations as plain data.
 */
export type CommentLocation = { ownerType: LocationRef['ownerType']; ownerId: string; workspaceId?: string | null; taskId?: string | null }

/** What a comment is on, as a client names it and as the record keeps it. */
export type CommentOnPlaceFile = { loc: CommentLocation; path: string }
export type CommentOnArtefact = { artefact: string; path: string }
export type CommentOnAttachment = { attachment: string }
export type CommentTarget = CommentOnPlaceFile | CommentOnArtefact | CommentOnAttachment

export function isPlaceTarget(t: CommentTarget): t is CommentOnPlaceFile {
  return 'loc' in t
}
export function isArtefactTarget(t: CommentTarget): t is CommentOnArtefact {
  return 'artefact' in t
}

const MAX_PATH = 4096
const isId = (v: unknown, max = 512): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && !v.includes('\0')
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * A path inside its folder, in its one spelling: `./`, empty parts and a trailing slash dropped. Null when it is
 * absolute, steps up (`..`) or names nothing.
 */
export function canonicalCommentPath(v: unknown): string | null {
  if (!isId(v, MAX_PATH)) return null
  if (/^(?:[\\/]|[A-Za-z]:)/.test(v)) return null
  const parts = v.split('/').filter(p => p !== '' && p !== '.')
  if (parts.length === 0 || parts.some(p => p === '..' || p.split('\\').includes('..'))) return null
  return parts.join('/')
}

/** The target a value names, with only the fields its kind has and its path in its one spelling; null when none. */
export function readCommentTarget(v: unknown): CommentTarget | null {
  if (!record(v)) return null
  if ('attachment' in v) return isAttachmentId(v.attachment) ? { attachment: v.attachment } : null
  if ('artefact' in v) {
    const path = canonicalCommentPath(v.path)
    return isArtefactId(v.artefact) && path ? { artefact: v.artefact, path } : null
  }
  const loc = v.loc
  if (!record(loc) || (loc.ownerType !== 'project' && loc.ownerType !== 'user') || !isId(loc.ownerId)) return null
  const workspaceId = loc.workspaceId ?? null
  const taskId = loc.taskId ?? null
  if ((workspaceId !== null && !isId(workspaceId)) || (taskId !== null && !isId(taskId)) || (workspaceId && taskId)) return null
  const path = canonicalCommentPath(v.path)
  if (!path) return null
  return { loc: { ownerType: loc.ownerType, ownerId: loc.ownerId, workspaceId, taskId }, path }
}

/** The one key for what a comment is on: what hq lists and counts a file's comments by. */
export function commentFileKey(t: CommentTarget): string {
  if ('attachment' in t) return `attachment:${t.attachment}`
  if ('artefact' in t) return `artefact:${t.artefact}:${t.path}`
  const where = t.loc.taskId ? `task:${t.loc.taskId}` : t.loc.workspaceId ? `workspace:${t.loc.workspaceId}` : 'files'
  return `place:${t.loc.ownerType}:${t.loc.ownerId}:${where}:${t.path}`
}

/** The place a place's file is in, as a source place (`project:<id>` or `person:<id>`). */
export function placeOfLocation(loc: Pick<LocationRef, 'ownerType' | 'ownerId'>): string {
  return `${loc.ownerType === 'user' ? 'person' : 'project'}:${loc.ownerId}`
}

/** A file's fingerprint: `sha256:` and the hex SHA-256 of its content. */
export function isFileFingerprint(v: unknown): v is string {
  return typeof v === 'string' && /^sha256:[0-9a-f]{64}$/.test(v)
}

export function fingerprintOfHex(hex: string): string {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('A fingerprint needs a SHA-256 in hex')
  return `sha256:${hex}`
}
