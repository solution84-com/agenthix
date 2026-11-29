/**
 * One new file into a folder of a location, written by its site's checked write (`location.uploadFile`, adr-0204):
 * the file manager's Upload, a copy of a conversation's attachment, and the deprecated `attach_file`. The bytes cross
 * the content transport, as every file's do; the site answers the name it wrote them under (a taken name is numbered)
 * and the path inside the location. Nothing here checks who is asking: every caller has.
 */
import {
  LOCATION_FILE_METHODS, type LocationRef, type LocationUploadFileParams, type LocationUploadFileResult,
} from '@agenthix/core'
import { openContentStream, ContentStreamFailed, type ContentStream } from '../sites/content'
import { translateFailure } from './locationFileStore'
import { resolveStorageSite } from './storageSite'

export const PLACE_UPLOAD_TIMEOUT_MS = 60_000

function sendAndRead(stream: ContentStream, body: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (stream.errored) return reject(stream.errored)
    const chunks: Buffer[] = []
    let settled = false
    const settle = (fn: () => void) => { if (!settled) { settled = true; clearTimeout(timer); fn() } }
    const timer = setTimeout(() => {
      stream.destroy()
      settle(() => reject(new ContentStreamFailed(`No answer within ${PLACE_UPLOAD_TIMEOUT_MS} ms`, 'timeout')))
    }, PLACE_UPLOAD_TIMEOUT_MS)
    timer.unref?.()
    stream.on('data', (chunk: Buffer) => chunks.push(chunk))
    stream.on('error', err => settle(() => reject(err)))
    stream.on('end', () => settle(() => resolve(Buffer.concat(chunks))))
    stream.on('close', () => settle(() => reject(stream.errored ?? new ContentStreamFailed('The stream closed before the site answered', 'disconnected'))))
    stream.end(body)
  })
}

/** Writes `bytes` as a new file `name` in `folder` (inside the location, `''` for its top). */
export async function uploadFileOnSite(loc: LocationRef, folder: string, name: string, bytes: Buffer): Promise<LocationUploadFileResult> {
  const siteId = await resolveStorageSite(loc)
  const method = LOCATION_FILE_METHODS.uploadFile
  const params: LocationUploadFileParams = { loc, folder, name, size: bytes.length }
  let answer: Buffer
  try {
    answer = await sendAndRead(await openContentStream(siteId, method, params), bytes)
  } catch (err) {
    return translateFailure(siteId, method, err)
  }
  const result = JSON.parse(answer.toString('utf-8')) as Partial<LocationUploadFileResult>
  if (typeof result.name !== 'string' || typeof result.path !== 'string') throw new Error(`${method}: the site answered without a name`)
  return { name: result.name, path: result.path }
}
