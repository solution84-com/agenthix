/**
 * `file.cutPicture` (site protocol 1.4; the unit's comments spec, *the part and re-finding it*, section 1, and
 * security rule 15): a small picture of an image's commented area, for the turn hq is building. The file is opened
 * exactly as `files.serve` opens it (`openSiteFile`: confined to its place, no link, no second hard link), its size
 * checked before a byte is read, read whole from that descriptor, and given to the decoder only when its first bytes
 * are PNG, JPEG, GIF or WebP. The decoder (sharp) works from memory to memory: nothing is written to disk, its cache
 * is off, and nothing of the content, the picture or the decoder's own words is logged or answered.
 *
 * The bytes are untrusted: they are bounded by size (`CUT_PICTURE_LIMITS.sourceBytes`), by the pixels the header
 * declares before anything is decoded (`sourcePixels`), by time (libvips' own timeout, and the whole cut raced
 * against `timeMs`), and by how many cuts run at once (`CUTS_AT_ONCE`, the rest refused as `busy`). Every failure is
 * one of the fixed refusals.
 */
import sharp, { type Metadata, type OutputInfo } from 'sharp'
import {
  CUT_PICTURE_LIMITS, CUT_PICTURE_SOURCE_MIMES, FILE_CUT_PICTURE_METHOD, LocationFileError, readArea, readFileRef,
  sniffSharedContent, type FileCutPictureRefusal, type FileCutPictureResult, type PlaceFileRef,
} from '@agenthix/core'
import { openSiteFile } from './openSiteFile'
import { fingerprintOf } from './fileFingerprint'
import type { FileHandle } from '../../agents/runtime/containedFile'

// Nothing of a file is kept in the decoder's memory between cuts.
sharp.cache(false)

/** How many cuts run at once on this site: each may hold one decoded image in memory. */
export const CUTS_AT_ONCE = 2
let running = 0

/** How many cuts are running now, a timed-out one included until its decoder stops. */
export const cutsRunning = (): number => running

const SOURCE_FORMATS = new Set(['png', 'jpeg', 'gif', 'webp'])
const refuse = (refusal: FileCutPictureRefusal): FileCutPictureResult => ({ ok: false, refusal })

class Refused extends Error {
  constructor(readonly refusal: FileCutPictureRefusal) {
    super(refusal)
  }
}

function readParams(params: unknown): { file: PlaceFileRef; area: unknown } {
  const p = params as { file?: unknown; area?: unknown } | null
  const file = readFileRef(p?.file)
  if (!file || file.space !== 'place' || file.commit !== undefined || !Array.isArray(p?.area)) {
    throw new LocationFileError('invalid', `${FILE_CUT_PICTURE_METHOD} needs a place's file and an area`)
  }
  return { file, area: p.area }
}

async function readAll(handle: FileHandle, size: number): Promise<Buffer> {
  const buf = Buffer.alloc(size)
  let filled = 0
  while (filled < size) {
    const { bytesRead } = await handle.read(buf, filled, size - filled, filled)
    if (bytesRead === 0) break
    filled += bytesRead
  }
  return buf.subarray(0, filled)
}

/** The area in whole pixels of an image `width` by `height`, at least one pixel each way and never past an edge. */
export function pixelsOf(area: [number, number, number, number], width: number, height: number) {
  const [l, t, w, h] = area
  const left = Math.min(width - 1, Math.floor(l * width))
  const top = Math.min(height - 1, Math.floor(t * height))
  return {
    left, top,
    width: Math.max(1, Math.min(width - left, Math.round(w * width))),
    height: Math.max(1, Math.min(height - top, Math.round(h * height))),
  }
}

async function cut(bytes: Buffer, area: [number, number, number, number]): Promise<FileCutPictureResult> {
  const sniffed = sniffSharedContent(bytes.subarray(0, 16), '')
  if (!sniffed || !(CUT_PICTURE_SOURCE_MIMES as readonly string[]).includes(sniffed.mime)) throw new Refused('not-an-image')
  const input = { limitInputPixels: CUT_PICTURE_LIMITS.sourcePixels, failOn: 'warning' as const, pages: 1, autoOrient: true }
  let meta: Metadata
  try {
    // The header only: no pixel is decoded here, so the pixel bound is applied below, by this code, to what it declares.
    meta = await sharp(bytes, { ...input, limitInputPixels: false }).metadata()
  } catch {
    throw new Refused('unreadable')
  }
  if (!meta.format || !SOURCE_FORMATS.has(meta.format) || !meta.width || !meta.height) throw new Refused('unreadable')
  // The header's own size, before a pixel is decoded: an image that declares more is never opened further.
  if (meta.width * meta.height > CUT_PICTURE_LIMITS.sourcePixels) throw new Refused('too-large')
  const shown = meta.autoOrient ?? { width: meta.width, height: meta.height }
  const region = pixelsOf(area, shown.width, shown.height)
  const seconds = Math.max(1, Math.floor(CUT_PICTURE_LIMITS.timeMs / 1000))
  const pipeline = () => sharp(bytes, input).timeout({ seconds }).extract(region)
    .resize(CUT_PICTURE_LIMITS.edge, CUT_PICTURE_LIMITS.edge, { fit: 'inside', withoutEnlargement: true })
  let out: { data: Buffer; info: OutputInfo }
  let mediaType: 'image/png' | 'image/jpeg' = 'image/png'
  try {
    out = await pipeline().png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true })
    if (out.data.length > CUT_PICTURE_LIMITS.pictureBytes) {
      out = await pipeline().flatten({ background: { r: 255, g: 255, b: 255 } }).jpeg({ quality: 80 }).toBuffer({ resolveWithObject: true })
      mediaType = 'image/jpeg'
    }
  } catch (err) {
    throw new Refused(/timeout/i.test((err as Error | null)?.message ?? '') ? 'timed-out' : 'unreadable')
  }
  if (out.data.length > CUT_PICTURE_LIMITS.pictureBytes) throw new Refused('too-large')
  return {
    ok: true, mediaType, data: out.data.toString('base64'), width: out.info.width, height: out.info.height,
    fingerprint: fingerprintOf(bytes),
  }
}

async function cutFile(file: PlaceFileRef, area: [number, number, number, number]): Promise<FileCutPictureResult> {
  const opened = await openSiteFile(file, FILE_CUT_PICTURE_METHOD)
  if (!opened.ok) return opened
  try {
    if (opened.stat.size > CUT_PICTURE_LIMITS.sourceBytes) return refuse('too-large')
    if (opened.stat.size === 0) return refuse('not-an-image')
    const bytes = await readAll(opened.handle, opened.stat.size)
    return await cut(bytes, area)
  } catch (err) {
    if (err instanceof Refused) return refuse(err.refusal)
    // The descriptor failed to read: the code only, never a path or a byte of the file.
    throw new LocationFileError('failed', `${FILE_CUT_PICTURE_METHOD} could not read the file (${(err as NodeJS.ErrnoException | null)?.code ?? 'unknown'})`)
  } finally {
    await opened.handle.close().catch(() => {})
  }
}

export async function fileCutPicture(params: unknown, limitMs: number = CUT_PICTURE_LIMITS.timeMs): Promise<FileCutPictureResult> {
  const { file, area: raw } = readParams(params)
  const area = readArea(raw)
  if (!area) return refuse('outside')
  if (running >= CUTS_AT_ONCE) return refuse('busy')
  running++
  // The slot is held until the cut itself ends, even after the answer timed out, so memory stays bounded.
  const work = cutFile(file, area).finally(() => { running-- })
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<FileCutPictureResult>(resolve => { timer = setTimeout(() => resolve(refuse('timed-out')), limitMs) })
  try {
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
    work.catch(() => {})
  }
}
