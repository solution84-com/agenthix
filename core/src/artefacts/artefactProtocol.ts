/**
 * What hq asks a site for an artefact's working copy (site protocol 1.2, artefacts spec section 4), on the content
 * transport. A working copy is in the calling run's scratch folder, a folder private to the run that the site removes
 * when the run ends; the site finds it from the run, which must be running there, and never from a path hq sends.
 *
 * - `artefact.collect`: the site reads the run's working copy through its open-folder walk (the copy-in rule, storage
 *   spec section 10) and answers a bundle: the manifest of every file with its SHA-256, then the bytes of each file
 *   whose path and hash hq does not already hold (`known`), then the end. A refused walk answers one `refused` frame,
 *   and nothing else.
 * - `artefact.place`: hq sends a bundle of an artefact's published files; the site writes them by its checked write
 *   into the run's working folder (replacing what was there) or into a folder `to` under the place's `container/`,
 *   where a taken name gets a number and nothing is overwritten. It answers `ArtefactPlaceResult` as JSON.
 *
 * A bundle is a run of frames, each a four-byte big-endian header length, the header as JSON, and the header's `size`
 * bytes. Platform-neutral: no `Buffer`.
 */
import type { CopyInRefusal } from '../storage/copyIn.js'
import { isSha256Hex, type ArtefactFile } from './artefactRecord.js'

export const ARTEFACT_SITE_METHODS = {
  collect: 'artefact.collect',
  place: 'artefact.place',
} as const

/** The run a working copy belongs to: its id and session, both checked by hq against the calling capability. */
export type ArtefactRunRef = { runId: string; sessionId: string }

export type ArtefactCollectParams = ArtefactRunRef & {
  artefactId: string
  /** Files hq already holds for the artefact; the site sends no bytes for a file with the same path and hash. */
  known: { path: string; sha256: string }[]
}

export type ArtefactPlaceInto =
  /** The run's working folder for the artefact, emptied first. */
  | ({ kind: 'working' } & ArtefactRunRef)
  /**
   * A folder of a place, relative to its `container/` (e.g. `files/designs`): the calling run's own place for
   * `artefact_copy`, or the place a person chose for Copy to…, which hq has checked they may write.
   * `inFolderNamed`: the files go in a new folder of this name under `to` (a taken name gets a number, never a
   * merge); the result's `folder` is that folder. Every copy sets it (client 1.9 / site 1.4, unreleased).
   */
  | { kind: 'folder'; ownerType: 'user' | 'project'; ownerId: string; to: string; inFolderNamed?: string }

export type ArtefactPlaceParams = { artefactId: string; into: ArtefactPlaceInto }

export type ArtefactPlaceRefusalCode =
  | 'run_not_here'
  | 'bad_destination'
  | 'outside'
  | 'not_a_folder'
  | 'copy_in'
  | 'too_many_names'
  | 'failed'

export type ArtefactPlaceResult =
  /** `folder`: the folder as the run sees it. `files`: each path in the artefact and the name it was written under. */
  | { ok: true; folder: string; files: { path: string; as: string }[] }
  | { ok: false; code: ArtefactPlaceRefusalCode; detail: string; refusal?: CopyInRefusal }

export type ArtefactBundleHeader =
  | { t: 'manifest'; files: ArtefactFile[]; folder: string }
  | { t: 'file'; path: string; size: number }
  | { t: 'refused'; code: 'run_not_here' | 'copy_in' | 'missing'; detail: string; refusal?: CopyInRefusal }
  | { t: 'end' }

/** The largest header a bundle frame may have: a manifest of the most files a copy takes, with room to spare. */
export const ARTEFACT_BUNDLE_MAX_HEADER_BYTES = 4 * 1024 * 1024

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

export function encodeBundleFrame(header: ArtefactBundleHeader, body: Uint8Array = new Uint8Array(0)): Uint8Array {
  const size = header.t === 'file' ? header.size : 0
  if (body.length !== size) throw new Error('A bundle frame carries exactly the bytes its header says')
  const head = encoder.encode(JSON.stringify(header))
  const out = new Uint8Array(4 + head.length + body.length)
  new DataView(out.buffer).setUint32(0, head.length)
  out.set(head, 4)
  out.set(body, 4 + head.length)
  return out
}

export type BundleFrame = { header: ArtefactBundleHeader; body: Uint8Array }

export class BundleMalformed extends Error {}

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isSize = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0

function isArtefactFile(v: unknown): v is ArtefactFile {
  return record(v) && typeof v.path === 'string' && isSize(v.size) && isSha256Hex(v.sha256)
}

function readHeader(v: unknown): ArtefactBundleHeader | null {
  if (!record(v)) return null
  switch (v.t) {
    case 'manifest':
      return Array.isArray(v.files) && v.files.every(isArtefactFile) && typeof v.folder === 'string'
        ? { t: 'manifest', files: v.files, folder: v.folder } : null
    case 'file':
      return typeof v.path === 'string' && isSize(v.size) ? { t: 'file', path: v.path, size: v.size } : null
    case 'refused':
      return (v.code === 'run_not_here' || v.code === 'copy_in' || v.code === 'missing') && typeof v.detail === 'string'
        ? { t: 'refused', code: v.code, detail: v.detail, ...(record(v.refusal) ? { refusal: v.refusal as CopyInRefusal } : {}) }
        : null
    case 'end':
      return { t: 'end' }
    default:
      return null
  }
}

/**
 * Every frame of a whole bundle, ending with `end` (or a lone `refused`); `BundleMalformed` for anything else: a
 * header that is not one of the frames, bytes past the end, or a bundle cut short. `maxBytes` bounds the whole.
 */
export function readBundle(bytes: Uint8Array, maxBytes: number): BundleFrame[] {
  if (bytes.length > maxBytes) throw new BundleMalformed('The bundle is larger than its cap')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const frames: BundleFrame[] = []
  let at = 0
  while (at < bytes.length) {
    if (at + 4 > bytes.length) throw new BundleMalformed('A frame was cut short')
    const length = view.getUint32(at)
    if (length > ARTEFACT_BUNDLE_MAX_HEADER_BYTES || at + 4 + length > bytes.length) throw new BundleMalformed('A header was too long or cut short')
    let parsed: unknown
    try {
      parsed = JSON.parse(decoder.decode(bytes.subarray(at + 4, at + 4 + length)))
    } catch {
      throw new BundleMalformed('A header was not JSON')
    }
    const header = readHeader(parsed)
    if (!header) throw new BundleMalformed('A header was not one of the frames')
    at += 4 + length
    const size = header.t === 'file' ? header.size : 0
    if (at + size > bytes.length) throw new BundleMalformed('A file was cut short')
    frames.push({ header, body: bytes.subarray(at, at + size) })
    at += size
    if (header.t === 'end' || header.t === 'refused') {
      if (at !== bytes.length) throw new BundleMalformed('Bytes followed the end')
      return frames
    }
  }
  throw new BundleMalformed('The bundle has no end')
}
