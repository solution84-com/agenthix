/**
 * The file viewer's place in the address (the file viewer's rule 6): `?open=<target>` on whatever page is under it, so
 * the browser's Back closes the viewer and the address, copied, opens the same file in the same viewer again.
 *
 * The target is the file and where the person came from, written as base64url JSON. It arrives from the address, so
 * it is read as any outside value is: each field checked, the file's name through core's `readFileRef`, and anything
 * else dropped. hq still checks the person's access when the file is opened.
 */
import { isCommentId, readFileRef, type SiteFileRef } from '@agenthix/core'
import { TASK_KEY } from '../../../shared/taskReferences'

export const VIEWER_PARAM = 'open'

/**
 * Where the person came from: a conversation, a task, or the page it was opened over. It also names the conversation
 * Chat opens (artefacts spec section 6): the conversation's own id, or the task's, whose conversation hq is asked for. Both are optional, so an address written before them still opens.
 */
export type ViewerFrom =
  | { kind: 'conversation'; conversationId?: string }
  | { kind: 'task'; taskKey: string; taskId?: string }
  | { kind: 'page' }

export type ViewerTarget =
  | {
    kind: 'file'
    ref: SiteFileRef
    /** The place's address (`/projects/QR`, `/chat`), for Copy link and Show in Files; null where none is known. */
    placePath: string | null
    /** The task a working file belongs to, by its key, for the folder line. */
    taskKey?: string
    from: ViewerFrom
    /** A comment on it (comments spec section 6): the view opens in Comments mode at that comment, its part outlined. */
    comment?: string
    /** Opened by *Comments · n* in the Files tool (comments spec section 6): the view opens in Comments mode. */
    panel?: 'comments'
  }
  /** A photo or file a person added to a conversation (adr-0203), by its conversation and id; its name for the bar. */
  | { kind: 'attachment'; conversationId: string; id: string; name: string; from: ViewerFrom; comment?: string }
  /**
   * An artefact (adr-0201), drawn full screen by its own view (artefacts spec section 6), by its id; `file`, one of its
   * files opened from *Files (n)*. Who may see it is hq's to decide when it is opened.
   */
  | { kind: 'artefact'; id: string; file?: string; from: ViewerFrom; comment?: string }
  /** A project's own artefact, or a status update (placeArtefacts/): no conversation and no comments. */
  | { kind: 'placeArtefact'; id: string; file?: string; from: ViewerFrom; comment?: undefined }

const PLACE_PATH = /^\/(?:projects\/[A-Za-z0-9_-]{1,64}|chat|space)$/
const ID = /^[A-Za-z0-9_-]{1,100}$/
const MAX_VALUE = 8192

/** A path inside an artefact, as its record names one: relative, no `..`, no empty part. */
function artefactFileOf(v: unknown): string | null {
  if (typeof v !== 'string' || v.length === 0 || v.length > 1024 || v.startsWith('/') || v.includes('\\')) return null
  return v.split('/').every(part => part !== '' && part !== '.' && part !== '..') ? v : null
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const taskKeyOf = (v: unknown): string | null => (typeof v === 'string' && TASK_KEY.test(v) ? v : null)

const idOf = (v: unknown): string | null => (typeof v === 'string' && ID.test(v) ? v : null)

function readFrom(v: unknown): ViewerFrom {
  if (!record(v)) return { kind: 'page' }
  if (v.kind === 'conversation') {
    const conversationId = idOf(v.conversationId)
    return conversationId ? { kind: 'conversation', conversationId } : { kind: 'conversation' }
  }
  const taskKey = v.kind === 'task' ? taskKeyOf(v.taskKey) : null
  if (!taskKey) return { kind: 'page' }
  const taskId = idOf(v.taskId)
  return taskId ? { kind: 'task', taskKey, taskId } : { kind: 'task', taskKey }
}

/** A target read from anywhere it may have been changed by hand: the checked target, or null. */
export function readViewerTarget(v: unknown): ViewerTarget | null {
  if (!record(v)) return null
  const from = readFrom(v.from)
  const comment = isCommentId(v.comment) ? { comment: v.comment } : {}
  if (v.kind === 'attachment') {
    if (typeof v.conversationId !== 'string' || !ID.test(v.conversationId) || typeof v.id !== 'string' || !ID.test(v.id)) return null
    const name = typeof v.name === 'string' && v.name.length <= 255 ? v.name : 'Attachment'
    return { kind: 'attachment', conversationId: v.conversationId, id: v.id, name, from, ...comment }
  }
  if (v.kind === 'artefact') {
    if (typeof v.id !== 'string' || !ID.test(v.id)) return null
    const file = artefactFileOf(v.file)
    return { kind: 'artefact', id: v.id, ...(file ? { file } : {}), from, ...comment }
  }
  if (v.kind === 'placeArtefact') {
    const id = idOf(v.id)
    const file = artefactFileOf(v.file)
    return id ? { kind: 'placeArtefact', id, ...(file ? { file } : {}), from } : null
  }
  if (v.kind !== 'file') return null
  const ref = readFileRef(v.ref)
  if (!ref || ref.space === 'upload') return null
  const placePath = typeof v.placePath === 'string' && PLACE_PATH.test(v.placePath) ? v.placePath : null
  const taskKey = taskKeyOf(v.taskKey)
  return { kind: 'file', ref, placePath, ...(taskKey ? { taskKey } : {}), from, ...comment, ...(v.panel === 'comments' ? { panel: 'comments' as const } : {}) }
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string): string | null {
  try {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'))
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, c => c.charCodeAt(0)))
  } catch {
    return null
  }
}

export function writeViewerTarget(target: ViewerTarget): string {
  return toBase64Url(JSON.stringify(target))
}

/** The target an address names, or null when it names none or names one wrongly. */
export function viewerTargetOf(search: string): ViewerTarget | null {
  const value = new URLSearchParams(search).get(VIEWER_PARAM)
  if (!value || value.length > MAX_VALUE) return null
  const text = fromBase64Url(value)
  if (text === null) return null
  try {
    return readViewerTarget(JSON.parse(text))
  } catch {
    return null
  }
}

/** The search with the viewer's target set, or taken off when `target` is null; everything else kept. */
export function withViewer(search: string, target: ViewerTarget | null): string {
  const params = new URLSearchParams(search)
  if (target) params.set(VIEWER_PARAM, writeViewerTarget(target))
  else params.delete(VIEWER_PARAM)
  const query = params.toString()
  return query ? `?${query}` : ''
}

/** Whether two targets name the same file, so opening it again changes nothing. */
export function sameTarget(a: ViewerTarget | null, b: ViewerTarget | null): boolean {
  return !!a && !!b && writeViewerTarget({ ...a, from: { kind: 'page' }, comment: undefined }) === writeViewerTarget({ ...b, from: { kind: 'page' }, comment: undefined })
}
