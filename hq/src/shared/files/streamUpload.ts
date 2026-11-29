/**
 * One file streamed as a request's body to one of hq's upload routes (core's `ATTACHMENT_UPLOAD_PATH`,
 * `PLACE_UPLOAD_PATH`), never as a data URL: what it is about goes in the query, the bytes as the body, with the
 * session's token as every operation sends it. `onProgress` is told the share sent so far, 0 to 1.
 */
import { getSessionId } from 'wasp/client/api'
import { config } from 'wasp/client'
import { ATTACHMENT_UPLOAD_PATH, PLACE_UPLOAD_PATH, type AttachmentView, type PlaceUploadResult } from '@agenthix/core'

export class UploadFailed extends Error {
  constructor(message: string, readonly status: number | null) { super(message) }
}

const NOT_REACHED = "The file didn't reach HQ. Check the connection and try again."

function streamTo<T>(path: string, params: Record<string, string>, file: Blob, onProgress?: (share: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${config.apiUrl}${path}?${new URLSearchParams(params).toString()}`)
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    const session = getSessionId()
    if (session) xhr.setRequestHeader('Authorization', `Bearer ${session}`)
    xhr.upload.onprogress = e => { if (onProgress && e.lengthComputable) onProgress(Math.min(1, e.loaded / e.total)) }
    xhr.onerror = () => reject(new UploadFailed(NOT_REACHED, null))
    xhr.onload = () => {
      let body: unknown = null
      try { body = JSON.parse(xhr.responseText) } catch { /* not JSON: said below */ }
      if (xhr.status >= 200 && xhr.status < 300 && body) return resolve(body as T)
      const message = (body as { message?: unknown } | null)?.message
      reject(new UploadFailed(typeof message === 'string' ? message : NOT_REACHED, xhr.status))
    }
    xhr.send(file)
  })
}

/** A photo or file of the message box, kept as the conversation's attachment before the message is sent. */
export function uploadAttachment(
  conversationId: string, file: File, opts: { channel?: string; onProgress?: (share: number) => void } = {},
): Promise<AttachmentView> {
  return streamTo(ATTACHMENT_UPLOAD_PATH, { conversationId, name: file.name, ...(opts.channel ? { channel: opts.channel } : {}) }, file, opts.onProgress)
}

export type PlaceFolder = { ownerType: 'project' | 'user'; ownerId: string; workspaceId?: string | null; taskId?: string | null; folder: string }

/** One file into a folder of a place, by the file manager's Upload; a taken name comes back numbered. */
export function uploadIntoPlace(at: PlaceFolder, file: File, onProgress?: (share: number) => void): Promise<PlaceUploadResult> {
  const params: Record<string, string> = { ownerType: at.ownerType, ownerId: at.ownerId, folder: at.folder, name: file.name }
  if (at.workspaceId) params.workspaceId = at.workspaceId
  if (at.taskId) params.taskId = at.taskId
  return streamTo(PLACE_UPLOAD_PATH, params, file, onProgress)
}
