/**
 * An upload's body as it streams in (attachments spec section 4; security rule 10): one file, the request's raw body,
 * never a data URL in JSON. It is read up to `cap` bytes and refused the moment it passes that, without reading on, so
 * a body that says nothing of its length is held to the cap all the same. A body that stops short is refused too.
 */
import type { Readable } from 'node:stream'

export class BodyTooLarge extends Error {
  constructor() { super('The upload is larger than this route takes') }
}

export class BodyCutShort extends Error {
  constructor() { super('The upload ended before all of it arrived') }
}

/** The whole body, at most `cap` bytes; `BodyTooLarge` past it, `BodyCutShort` when it stops before its stated length. */
export function readCappedBody(req: Readable & { headers?: Record<string, unknown> }, cap: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const stated = Number(req.headers?.['content-length'])
    if (Number.isFinite(stated) && stated > cap) {
      req.resume()
      return reject(new BodyTooLarge())
    }
    const chunks: Buffer[] = []
    let size = 0
    let done = false
    const finish = (fn: () => void) => { if (!done) { done = true; fn() } }
    req.on('data', (chunk: Buffer) => {
      if (done) return
      size += chunk.length
      if (size > cap) {
        finish(() => reject(new BodyTooLarge()))
        req.pause()
        return
      }
      chunks.push(chunk)
    })
    req.on('error', err => finish(() => reject(err)))
    req.on('aborted', () => finish(() => reject(new BodyCutShort())))
    req.on('end', () => finish(() => {
      if (Number.isFinite(stated) && stated !== size) return reject(new BodyCutShort())
      resolve(Buffer.concat(chunks))
    }))
  })
}
