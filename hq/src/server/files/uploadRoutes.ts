/**
 * What the two streamed upload routes share (`ATTACHMENT_UPLOAD_PATH`, `PLACE_UPLOAD_PATH`): the body read with its
 * cap, the public demo's smaller cap and byte budget (live demo spec: uploads are capped), and every refusal answered
 * as JSON `{ message }` with its status, as Wasp's operations answer theirs.
 */
import type { Request, Response } from 'express'
import { HttpError } from 'wasp/server'
import { demoOn } from '../../demo/demoMode'
import { DEMO_UPLOAD_MAX_BYTES, DEMO_UPLOAD_TOO_LARGE } from '../../demo/uploads'
import { giveBytes, takeBytes } from '../../demo/guard/storageBudget'
import { Logger } from '../utils/logger'
import { BodyCutShort, BodyTooLarge, readCappedBody } from './streamedBody'

const logger = new Logger('Upload')

export type UploadDeps = {
  demo(): boolean
  read(req: Request, cap: number): Promise<Buffer>
  take(userId: string, bytes: number): Promise<string | null>
  give(userId: string, bytes: number): Promise<void>
}

export const uploadDeps: UploadDeps = {
  demo: demoOn,
  read: readCappedBody,
  take: takeBytes,
  give: giveBytes,
}

export const queryText = (req: Request, key: string): string | undefined => {
  const v = req.query?.[key]
  return typeof v === 'string' ? v : undefined
}

/**
 * Reads the body (at most `cap`, or the demo's), counts it against the demo's budget, runs `work` with it and answers
 * its result as JSON. Bytes the demo counted are given back when `work` fails.
 */
export async function answerUpload<T>(
  req: Request, res: Response, userId: string | undefined, opts: { cap: number; tooLarge: string; nothing: string },
  work: (bytes: Buffer, userId: string) => Promise<T>, deps: UploadDeps = uploadDeps,
): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store')
  if (!userId) return void res.status(401).json({ message: 'Sign in to upload a file.' })
  const demo = deps.demo()
  let bytes: Buffer
  try {
    bytes = await deps.read(req, demo ? Math.min(opts.cap, DEMO_UPLOAD_MAX_BYTES) : opts.cap)
  } catch (err) {
    if (err instanceof BodyTooLarge) return void res.status(413).json({ message: demo ? DEMO_UPLOAD_TOO_LARGE : opts.tooLarge })
    if (err instanceof BodyCutShort) return void res.status(400).json({ message: `The file did not arrive whole. Try again. ${opts.nothing}` })
    throw err
  }
  let charged = 0
  if (demo) {
    const refusal = await deps.take(userId, bytes.length)
    if (refusal) return void res.status(403).json({ message: refusal, demo: true })
    charged = bytes.length
  }
  try {
    res.json(await work(bytes, userId))
  } catch (err) {
    if (charged > 0) await deps.give(userId, charged).catch(e => logger.warn('could not give back bytes', e))
    if (err instanceof HttpError) return void res.status(err.statusCode).json({ message: err.message })
    logger.error(`upload failed: ${err instanceof Error ? err.message : String(err)}`)
    res.status(500).json({ message: `HQ couldn't keep the file. Try again. ${opts.nothing}` })
  }
}
