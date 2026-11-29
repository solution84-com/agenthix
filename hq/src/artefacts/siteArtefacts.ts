/**
 * hq's two asks of a site for artefacts (site protocol 1.2; core's `artefacts/artefactProtocol.ts`), on the content
 * transport: `artefact.collect` reads a run's working copy, `artefact.place` writes published files into a run's working
 * folder or a folder of a place. Nothing here checks who asks: the tool's or the person's operation has.
 */
import {
  ARTEFACT_SITE_METHODS, BundleMalformed, COPY_IN_MAX_FILES, COPY_IN_MAX_PATH_CHARS, COPY_IN_MAX_TOTAL_BYTES,
  encodeBundleFrame, readBundle,
  type ArtefactCollectParams, type ArtefactPlaceParams, type ArtefactPlaceResult, type BundleFrame,
} from '@agenthix/core'
import { openContentStream, ContentStreamFailed, type ContentStream } from '../sites/content'
import { translateFailure } from '../storage/locationFileStore'

export const ARTEFACT_SITE_TIMEOUT_MS = 120_000

/** The most a bundle may be: every file a copy takes, a manifest naming each, and each frame's header. */
export const ARTEFACT_BUNDLE_MAX_BYTES = COPY_IN_MAX_TOTAL_BYTES + 2 * COPY_IN_MAX_FILES * (COPY_IN_MAX_PATH_CHARS + 256)

function exchange(stream: ContentStream, body: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    if (stream.errored) return reject(stream.errored)
    const chunks: Buffer[] = []
    let size = 0
    let settled = false
    const settle = (fn: () => void) => { if (!settled) { settled = true; clearTimeout(timer); fn() } }
    const timer = setTimeout(() => {
      stream.destroy()
      settle(() => reject(new ContentStreamFailed(`No answer within ${ARTEFACT_SITE_TIMEOUT_MS} ms`, 'timeout')))
    }, ARTEFACT_SITE_TIMEOUT_MS)
    timer.unref?.()
    stream.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > maxBytes) {
        stream.destroy()
        settle(() => reject(new BundleMalformed('The site answered more than an artefact may hold')))
        return
      }
      chunks.push(chunk)
    })
    stream.on('error', err => settle(() => reject(err)))
    stream.on('end', () => settle(() => resolve(new Uint8Array(Buffer.concat(chunks)))))
    stream.on('close', () => settle(() => reject(stream.errored ?? new ContentStreamFailed('The stream closed before the site answered', 'disconnected'))))
    stream.end(Buffer.from(body.buffer, body.byteOffset, body.byteLength))
  })
}

/** Whether a failure means the site does not serve the method yet: one from before site protocol 1.2. */
export function isUnknownMethod(err: unknown): boolean {
  return err instanceof ContentStreamFailed && err.code === 'unknown_method'
}

async function onSite<T>(siteId: string, method: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (err) {
    if (isUnknownMethod(err) || err instanceof BundleMalformed) throw err
    return translateFailure(siteId, method, err)
  }
}

/** The run's working copy, as the site's walk read it: its frames, checked to be a bundle. */
export function collectOnSite(siteId: string, params: ArtefactCollectParams): Promise<BundleFrame[]> {
  const method = ARTEFACT_SITE_METHODS.collect
  return onSite(siteId, method, async () => {
    const answer = await exchange(await openContentStream(siteId, method, params), new Uint8Array(0), ARTEFACT_BUNDLE_MAX_BYTES)
    return readBundle(answer, ARTEFACT_BUNDLE_MAX_BYTES)
  })
}

export function placeBundle(files: readonly { path: string; bytes: Uint8Array }[]): Uint8Array {
  const frames = [
    ...files.map(f => encodeBundleFrame({ t: 'file', path: f.path, size: f.bytes.length }, f.bytes)),
    encodeBundleFrame({ t: 'end' }),
  ]
  const out = new Uint8Array(frames.reduce((n, f) => n + f.length, 0))
  let o = 0
  for (const f of frames) {
    out.set(f, o)
    o += f.length
  }
  return out
}

function readPlaceResult(raw: Uint8Array): ArtefactPlaceResult {
  const v = JSON.parse(Buffer.from(raw).toString('utf-8')) as Partial<ArtefactPlaceResult> & Record<string, unknown>
  if (v.ok === true && typeof v.folder === 'string' && Array.isArray(v.files)) return v as ArtefactPlaceResult
  if (v.ok === false && typeof v.code === 'string' && typeof v.detail === 'string') return v as ArtefactPlaceResult
  throw new BundleMalformed('The site answered something that is not a place result')
}

/** Writes the files where `params` says, and answers what the site wrote. */
export function placeOnSite(siteId: string, params: ArtefactPlaceParams, files: readonly { path: string; bytes: Uint8Array }[]): Promise<ArtefactPlaceResult> {
  const method = ARTEFACT_SITE_METHODS.place
  return onSite(siteId, method, async () => {
    const answer = await exchange(await openContentStream(siteId, method, params), placeBundle(files), 4 * 1024 * 1024)
    return readPlaceResult(answer)
  })
}
