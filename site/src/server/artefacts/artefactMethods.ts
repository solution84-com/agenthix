/**
 * `artefact.collect` and `artefact.place` (site protocol 1.2; core's `artefacts/artefactProtocol.ts`), on the content
 * transport. hq checked who asks and what they may reach before it asks; the params carry no person (adr-0042), and
 * the site still finds every folder itself, from the run or the place, never from a path hq sends.
 *
 * - **collect** reads the run's working copy only through the open-folder walk (`readCopyIn`, the copy-in rule): a
 *   symbolic link, a second hard link, a special file or a file over the caps refuses the whole read, naming the entry.
 * - **place** writes by the checked write: into the run's working folder, emptied first; or into a folder `to` under a
 *   place's `container/`, reached through open folders with no link on the way, each file made new (a taken name gets
 *   a number, never an overwrite), and what the call wrote removed again if any file fails.
 *
 * Both handlers end their own half of the stream and never read it with `for await` (contentMethods.ts).
 */
import fs from 'node:fs/promises'
import { constants as C } from 'node:fs'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import {
  ARTEFACT_SITE_METHODS, BundleMalformed, COPY_IN_MAX_FILES, COPY_IN_MAX_PATH_CHARS, COPY_IN_MAX_TOTAL_BYTES,
  copyInListRefusal, copyInPathProblem, encodeBundleFrame, isCopyInName, numberedFolderName, readBundle,
  type ArtefactBundleHeader, type ArtefactPlaceResult,
} from '@agenthix/core'
import type { ContentStream } from '../hq/content/contentStream'
import type { ContentHandler } from '../hq/content/contentMethods'
import { parseParams } from '../storage/locationContainment'
import { placeContainerDir } from '../storage/paths'
import { CopyInRefused, readCopyIn, writeCopyIn, type CopyInFile } from '../storage/copyIn'
import {
  closeDir, confirmDir, inDir, LinkRefused, lstatIn, openChildDir, openDirPath, openRoot, type Dir,
} from '../../agents/runtime/safeTree'
import { removeEntryIn } from '../../agents/runtime/homeFolder'
import { isScratchName, runFolderRel, runScratchOf } from './runScratch'

const ID = z.string().refine(isScratchName)
const RUN = { runId: ID, sessionId: z.string().min(1).max(200) }
const COLLECT = z.object({
  ...RUN, artefactId: ID,
  known: z.array(z.object({ path: z.string().max(COPY_IN_MAX_PATH_CHARS), sha256: z.string().regex(/^[0-9a-f]{64}$/) })).max(COPY_IN_MAX_FILES),
})
const PLACE = z.object({
  artefactId: ID,
  into: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('working'), ...RUN }),
    z.object({ kind: z.literal('folder'), ownerType: z.enum(['user', 'project']), ownerId: ID, to: z.string().max(COPY_IN_MAX_PATH_CHARS), inFolderNamed: z.string().max(COPY_IN_MAX_PATH_CHARS).optional() }),
  ]),
})

/** The most hq may send in one place: every file a copy takes and its frames. */
export const PLACE_MAX_BYTES = COPY_IN_MAX_TOTAL_BYTES + 2 * COPY_IN_MAX_FILES * (COPY_IN_MAX_PATH_CHARS + 256)
/** How many numbered names are tried for one taken name. */
const MAX_NUMBER = 1000

const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

function answer(stream: ContentStream, body: Uint8Array | string): Promise<void> {
  return new Promise(resolve => stream.end(typeof body === 'string' ? Buffer.from(body, 'utf-8') : Buffer.from(body), () => resolve()))
}

function bundleOf(frames: Uint8Array[]): Uint8Array {
  return Buffer.concat(frames.map(f => Buffer.from(f.buffer, f.byteOffset, f.byteLength)))
}

function refusedFrame(h: Extract<ArtefactBundleHeader, { t: 'refused' }>): Uint8Array {
  return encodeBundleFrame(h)
}

/** The run's working copy of one artefact, as a bundle: every file's manifest, and the bytes of those hq lacks. */
export async function collect(params: unknown): Promise<Uint8Array> {
  const p = parseParams(COLLECT, params, ARTEFACT_SITE_METHODS.collect)
  const scratch = runScratchOf(p.runId, p.sessionId)
  if (!scratch) return refusedFrame({ t: 'refused', code: 'run_not_here', detail: 'the run is not going on this site' })
  const root = { base: scratch.serverRoot, rel: `${runFolderRel(scratch, p.runId)}/${p.artefactId}` }
  try {
    await closeDir(await openRoot(root))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return refusedFrame({ t: 'refused', code: 'missing', detail: 'there is no working folder for it' })
    if (err instanceof LinkRefused) return refusedFrame({ t: 'refused', code: 'copy_in', detail: 'its working folder is reached through a link' })
    throw err
  }
  let files: CopyInFile[]
  try {
    files = await readCopyIn(root)
  } catch (err) {
    if (err instanceof CopyInRefused) return refusedFrame({ t: 'refused', code: 'copy_in', detail: err.refusal.detail, refusal: err.refusal })
    throw err
  }
  const known = new Set(p.known.map(k => `${k.path}\n${k.sha256}`))
  const manifest = files.map(f => ({ path: f.path, size: f.bytes.length, sha256: sha256(f.bytes) }))
  const frames = [encodeBundleFrame({ t: 'manifest', files: manifest, folder: `${scratch.visibleRoot}/${root.rel}` })]
  files.forEach((f, i) => {
    if (!known.has(`${f.path}\n${manifest[i].sha256}`)) frames.push(encodeBundleFrame({ t: 'file', path: f.path, size: f.bytes.length }, f.bytes))
  })
  frames.push(encodeBundleFrame({ t: 'end' }))
  return bundleOf(frames)
}

function filesOfBundle(bytes: Uint8Array): CopyInFile[] {
  const frames = readBundle(bytes, PLACE_MAX_BYTES)
  if (frames[frames.length - 1].header.t !== 'end') throw new BundleMalformed('A place bundle ends with its end')
  return frames.slice(0, -1).map(f => {
    if (f.header.t !== 'file') throw new BundleMalformed('A place bundle holds only files')
    return { path: f.header.path, bytes: Buffer.from(f.body) }
  })
}

const refuse = (code: Extract<ArtefactPlaceResult, { ok: false }>['code'], detail: string): ArtefactPlaceResult => ({ ok: false, code, detail })

function fromCopyIn(err: unknown): ArtefactPlaceResult {
  if (err instanceof CopyInRefused) return { ok: false, code: 'copy_in', detail: err.refusal.detail, refusal: err.refusal }
  if (err instanceof LinkRefused) return refuse('outside', 'a link stands on the way')
  throw err
}

/** Writes the files where the params say, and answers what was written. */
export async function place(params: unknown, body: Uint8Array): Promise<ArtefactPlaceResult> {
  const p = parseParams(PLACE, params, ARTEFACT_SITE_METHODS.place)
  const files = filesOfBundle(body)
  const refusal = copyInListRefusal(files.map(f => ({ path: f.path, size: f.bytes.length })))
  if (refusal) return { ok: false, code: 'copy_in', detail: refusal.detail, refusal }
  return p.into.kind === 'working'
    ? placeWorking(p.into.runId, p.into.sessionId, p.artefactId, files)
    : placeInFolder(p.into.ownerType, p.into.ownerId, p.into.to, files, p.into.inFolderNamed)
}

async function placeWorking(runId: string, sessionId: string, artefactId: string, files: CopyInFile[]): Promise<ArtefactPlaceResult> {
  const scratch = runScratchOf(runId, sessionId)
  if (!scratch) return refuse('run_not_here', 'the run is not going on this site')
  let base: Dir | null = null
  let conversation: Dir | null = null
  let run: Dir | null = null
  let dest: Dir | null = null
  try {
    base = await openRoot(scratch.serverRoot)
    // The conversation's folder is made only as the run starts (registerRunScratch): the launcher's rule for the
    // run's commands holds that one, so a folder made here instead would be one they cannot reach.
    conversation = await openChildDir(base, scratch.sessionId)
    if (!conversation) return refuse('failed', 'the run folder could not be made')
    run = await openChildDir(conversation, runId, { create: true })
    if (!run) return refuse('failed', 'the run folder could not be made')
    // A working copy is the published files exactly: whatever stood there goes first, a link removed, never followed.
    await removeEntryIn(run, artefactId)
    dest = await openChildDir(run, artefactId, { create: true })
    if (!dest) return refuse('failed', 'the working folder could not be made')
    await writeCopyIn(dest, files)
    return { ok: true, folder: `${scratch.visibleRoot}/${runFolderRel(scratch, runId)}/${artefactId}`, files: files.map(f => ({ path: f.path, as: f.path })) }
  } catch (err) {
    return fromCopyIn(err)
  } finally {
    if (dest) await closeDir(dest)
    if (run) await closeDir(run)
    if (conversation) await closeDir(conversation)
    if (base) await closeDir(base)
  }
}

/** `report (2).html` for `report.html`; `README (2)` for a name with no extension. */
export function numberedName(name: string, n: number): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`
}

async function createFree(dir: Dir, name: string, bytes: Buffer): Promise<string> {
  for (let n = 1; n <= MAX_NUMBER; n++) {
    const candidate = n === 1 ? name : numberedName(name, n)
    let handle: fs.FileHandle
    try {
      handle = await fs.open(inDir(dir, candidate), C.O_WRONLY | C.O_CREAT | C.O_EXCL | C.O_NOFOLLOW, 0o644)
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code === 'EEXIST' || code === 'ELOOP') continue
      throw err
    }
    try {
      await handle.writeFile(bytes)
    } catch (err) {
      await handle.close().catch(() => {})
      await fs.rm(inDir(dir, candidate), { force: true }).catch(() => {})
      throw err
    }
    await handle.close()
    await confirmDir(dir)
    return candidate
  }
  throw new Error('too_many_names')
}

/**
 * Makes the folder `name` under `parent` that did not exist (`Name`, then `Name (2)`...), by an exclusive create: a
 * taken name, a file or a link standing there, is never used, so nothing is merged into or written through.
 */
async function makeFreeFolder(parent: Dir, name: string): Promise<string> {
  for (let n = 1; n <= MAX_NUMBER; n++) {
    const candidate = numberedFolderName(name, n)
    try {
      await fs.mkdir(inDir(parent, candidate), { mode: 0o755 })
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') continue
      throw err
    }
    await confirmDir(parent)
    return candidate
  }
  throw new Error('too_many_names')
}

async function placeInFolder(
  ownerType: 'user' | 'project', ownerId: string, destination: string, files: CopyInFile[], inFolderNamed?: string,
): Promise<ArtefactPlaceResult> {
  if (copyInPathProblem(destination)) return refuse('bad_destination', 'the folder is not a plain path inside the place')
  if (inFolderNamed !== undefined && !isCopyInName(inFolderNamed)) return refuse('bad_destination', 'the new folder is not a plain name')
  let to = destination
  const containerDir = placeContainerDir(ownerType, ownerId)
  if (!(await fs.lstat(containerDir).catch(() => null))) return refuse('bad_destination', "the place's folder is not on this site")
  const written: { dir: string; name: string }[] = []
  let root: Dir | null = null
  let made: string | null = null
  // What this call made it removes again if it fails: the new folder and what it holds (a link inside is unlinked, never followed).
  const removeMade = async () => {
    if (made === null || !root) return
    const parent = await openDirPath(root, destination).catch(() => null)
    if (!parent) return
    try {
      await fs.rm(inDir(parent, made), { recursive: true, force: true }).catch(() => {})
    } finally {
      await closeDir(parent, root)
    }
  }
  const fail = async (result: ArtefactPlaceResult | null) => {
    const undone = await undo(root as Dir, written, result)
    await removeMade()
    return undone
  }
  try {
    root = await openRoot(containerDir)
    if (inFolderNamed !== undefined) {
      const parent = await openDirPath(root, destination, { create: true })
      if (!parent) return refuse('not_a_folder', 'the folder could not be made')
      try {
        made = await makeFreeFolder(parent, inFolderNamed)
      } finally {
        await closeDir(parent, root)
      }
      to = `${destination}/${made}`
      if (copyInPathProblem(to)) {
        await removeMade()
        return refuse('bad_destination', 'the folder is not a plain path inside the place')
      }
    }
    const out: { path: string; as: string }[] = []
    for (const f of files) {
      const parts = f.path.split('/')
      const name = parts.pop() as string
      const folder = [to, ...parts].join('/')
      const dir = await openDirPath(root, folder, { create: true })
      if (!dir) return await fail(refuse('not_a_folder', 'the folder could not be made'))
      try {
        const entry = await lstatIn(dir, name)
        if (entry?.isDirectory()) return await fail(refuse('not_a_folder', `a folder stands where ${f.path} goes`))
        const as = await createFree(dir, name, f.bytes)
        written.push({ dir: folder, name: as })
        out.push({ path: f.path, as: [...parts, as].join('/') })
      } finally {
        await closeDir(dir, root)
      }
    }
    return { ok: true, folder: to, files: out }
  } catch (err) {
    if (root && err instanceof Error && err.message === 'too_many_names') return fail(refuse('too_many_names', 'too many files share these names'))
    if (root) await fail(null)
    return fromCopyIn(err)
  } finally {
    if (root) await closeDir(root)
  }
}

async function undo(root: Dir, written: { dir: string; name: string }[], result: ArtefactPlaceResult | null): Promise<ArtefactPlaceResult> {
  for (const w of written) {
    const dir = await openDirPath(root, w.dir).catch(() => null)
    if (!dir) continue
    try {
      if ((await lstatIn(dir, w.name).catch(() => null))?.isFile()) await fs.unlink(inDir(dir, w.name)).catch(() => {})
    } finally {
      await closeDir(dir, root)
    }
  }
  written.length = 0
  return result ?? refuse('failed', 'the site could not write the files')
}

export const handleArtefactCollect: ContentHandler = async (stream, params) => {
  stream.resume()
  await answer(stream, await collect(params))
}

export const handleArtefactPlace: ContentHandler = (stream, params) =>
  new Promise<void>((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    const onData = (chunk: Buffer) => {
      size += chunk.length
      if (size > PLACE_MAX_BYTES) {
        stream.removeListener('data', onData)
        stream.pause()
        reject(new BundleMalformed(`${ARTEFACT_SITE_METHODS.place}: more than an artefact may hold`))
        setImmediate(() => stream.destroy())
        return
      }
      chunks.push(chunk)
    }
    stream.on('data', onData)
    stream.on('error', reject)
    stream.on('end', () => {
      place(params, new Uint8Array(Buffer.concat(chunks)))
        .then(result => answer(stream, JSON.stringify(result)))
        .then(resolve, reject)
    })
  })
