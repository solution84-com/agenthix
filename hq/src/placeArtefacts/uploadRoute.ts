/**
 * `POST /api/artefacts/upload?path=<path in the artefact>`, one file as the body, with the token start_artefact_upload
 * gave as its bearer (uploads.ts). The token is in a header, never the address, so no log or history keeps it.
 */
import type { Request, Response } from 'express'
import { HttpError, type MiddlewareConfigFn } from 'wasp/server'
import { answerUpload, queryText } from '../server/files/uploadRoutes'
import { UPLOAD_FILE_MAX_BYTES, keepUploaded, uploadOfToken } from './uploads'

export async function artefactUploadApi(req: Request, res: Response, _context: unknown): Promise<void> {
  let upload: Awaited<ReturnType<typeof uploadOfToken>>
  try {
    upload = await uploadOfToken(req.headers.authorization)
  } catch (err) {
    if (err instanceof HttpError) return void res.status(err.statusCode).json({ message: err.message })
    throw err
  }
  await answerUpload(
    req, res, upload.userId,
    { cap: UPLOAD_FILE_MAX_BYTES, tooLarge: `A file is at most ${UPLOAD_FILE_MAX_BYTES} bytes.`, nothing: 'The file was not kept.' },
    bytes => keepUploaded(upload, queryText(req, 'path'), bytes),
  )
}

/** The body is the file whatever its content type says: a page sent as a form or as JSON must not be parsed as one. */
export const rawUploadBody: MiddlewareConfigFn = config => {
  const kept = new Map(config)
  kept.delete('express.json')
  kept.delete('express.urlencoded')
  return kept
}
