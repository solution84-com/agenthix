/**
 * `location.uploadFile` (site protocol 1.2; adr-0204): one new file written into a folder of a location — a person's
 * Upload in the file manager, a copy of a conversation's attachment (`attachment_copy`, Copy to…), an agent's
 * deprecated `attach_file`. hq decided who may write there before it asks; the params carry no person (adr-0042).
 *
 * Agents write these folders, so this is the checked write (adr-0173): the folder is reached from the place's
 * `container/` one open folder at a time, never through a link (`safeTree.ts`), made where missing; the file is
 * created exclusively in that open folder, never following a link, and confirmed to be a regular file with one name
 * before the open folder is confirmed again. Nothing already there is replaced: a taken name gets the first free number
 * (`shot (2).png`). A stream that ends short or runs long writes nothing. Writes to one place are taken one at a time.
 */
import fs from 'node:fs/promises'
import { constants as C } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import {
  LOCATION_FILE_METHODS, LocationFileError, PLACE_UPLOAD_MAX_BYTES, copyInPathProblem, numberedFileName,
  placeFileNameProblem, type LocationFileErrorCode, type LocationRef, type LocationUploadFileResult,
} from '@agenthix/core'
import { LOC_REF_SCHEMA } from './locationFileMethods'
import { describeLocation, parseParams } from './locationContainment'
import { getCodeDir, locationDir, placeContainerDir } from './paths'
import { lstatSync } from 'node:fs'
import { closeDir, confirmDir, inDir, LinkRefused, openDirPath, openRoot, type Dir } from '../../agents/runtime/safeTree'
import type { ContentHandler } from '../hq/content/contentMethods'

const METHOD = LOCATION_FILE_METHODS.uploadFile
const PARAMS = z.object({
  loc: LOC_REF_SCHEMA,
  folder: z.string().max(1024),
  name: z.string().max(1024),
  size: z.number().int().min(0).max(PLACE_UPLOAD_MAX_BYTES),
})
/** How many numbered names are tried before the folder is taken to be full of one name. */
const MAX_NUMBER = 1000

function refusal(code: LocationFileErrorCode, loc: LocationRef, name: string, why: string): LocationFileError {
  return new LocationFileError(code, `${METHOD} "${name}" in ${describeLocation(loc)}: ${why}`)
}

/** The location's folder below the place's `container/`, as parts: `files`, `tasks/<id>` or `workspaces/<id>`. */
function locationParts(loc: LocationRef): { container: string; rel: string } {
  const container = placeContainerDir(loc.ownerType, loc.ownerId)
  return { container, rel: path.relative(container, locationDir(loc)).split(path.sep).join('/') }
}

/**
 * Whether the location is a repository workspace: its files are its `main` in the code space, mounted read-only where
 * the workspace's folder is (adr-0173), so a file written under `container/workspaces/<id>/` would be hidden from
 * every container. Its files change only through its branches.
 */
function isRepositoryWorkspace(loc: LocationRef): boolean {
  if (!loc.workspaceId || loc.taskId) return false
  try {
    const code = getCodeDir({ ownerType: loc.ownerType, ownerId: loc.ownerId, workspaceId: loc.workspaceId })
    return lstatSync(path.join(code, '.git'), { throwIfNoEntry: false })?.isDirectory() ?? false
  } catch {
    return false
  }
}

/** The destination folder, opened through open folders from the place's `container/`, made where missing. */
async function openFolder(loc: LocationRef, folder: string, name: string): Promise<Dir> {
  let parts: { container: string; rel: string }
  try {
    parts = locationParts(loc)
  } catch {
    throw refusal('invalid', loc, name, 'the place is not one')
  }
  let base: Dir
  try {
    base = await openRoot(parts.container)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw refusal('not_found', loc, name, "the place's files are not on this site")
    if (err instanceof LinkRefused) throw refusal('refused', loc, name, "a link stands in for the place's folder")
    throw err
  }
  try {
    const dir = await openDirPath(base, folder ? `${parts.rel}/${folder}` : parts.rel, { create: true })
    if (!dir) throw refusal('not_found', loc, name, 'the folder could not be made')
    return { ...dir, rel: folder }
  } catch (err) {
    if (err instanceof LinkRefused) {
      throw refusal(err.linkKind === 'not_a_directory' ? 'not_a_directory' : 'refused', loc, name, 'a link or a file stands where a folder of the path should be')
    }
    throw err
  } finally {
    await closeDir(base)
  }
}

async function createFree(dir: Dir, loc: LocationRef, name: string, body: Buffer): Promise<string> {
  for (let n = 1; n <= MAX_NUMBER; n++) {
    const candidate = n === 1 ? name : numberedFileName(name, n)
    let handle: fs.FileHandle
    try {
      handle = await fs.open(inDir(dir, candidate), C.O_WRONLY | C.O_CREAT | C.O_EXCL | C.O_NOFOLLOW | C.O_NONBLOCK, 0o644)
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code === 'EEXIST' || code === 'ELOOP') continue
      throw err
    }
    try {
      const stat = await handle.stat({ bigint: true })
      if (!stat.isFile() || stat.nlink !== 1n) throw refusal('refused', loc, name, 'the new file has another name')
      await confirmDir(dir)
      await handle.writeFile(body)
      await handle.sync()
      await confirmDir(dir)
      await handle.close()
      return candidate
    } catch (err) {
      await handle.close().catch(() => {})
      await fs.unlink(inDir(dir, candidate)).catch(() => {})
      throw err
    }
  }
  throw refusal('too_many', loc, name, 'too many files share the name')
}

const queues = new Map<string, Promise<unknown>>()

function oneAtATime<T>(key: string, work: () => Promise<T>): Promise<T> {
  const before = queues.get(key) ?? Promise.resolve()
  const next = before.catch(() => {}).then(work)
  queues.set(key, next)
  void next.catch(() => {}).finally(() => { if (queues.get(key) === next) queues.delete(key) })
  return next
}

export async function uploadFile(params: unknown, body: Buffer): Promise<LocationUploadFileResult> {
  const { loc, folder, name, size } = parseParams(PARAMS, params, METHOD)
  const nameProblem = placeFileNameProblem(name)
  if (nameProblem) throw refusal('invalid', loc, name, nameProblem)
  if (folder !== '') {
    const folderProblem = copyInPathProblem(folder)
    if (folderProblem) throw refusal('invalid', loc, name, `the folder: ${folderProblem}`)
  }
  if (body.length !== size) throw refusal('invalid', loc, name, `the stream carried ${body.length} bytes, not ${size}`)
  if (isRepositoryWorkspace(loc)) throw refusal('refused', loc, name, "a repository workspace's files change only through its branches")
  return oneAtATime(`${loc.ownerType}/${loc.ownerId}`, async () => {
    try {
      const dir = await openFolder(loc, folder, name)
      try {
        const written = await createFree(dir, loc, name, body)
        return { name: written, path: folder ? `${folder}/${written}` : written }
      } finally {
        await closeDir(dir)
      }
    } catch (err) {
      if (err instanceof LocationFileError) throw err
      if (err instanceof LinkRefused) throw refusal('refused', loc, name, 'a folder of the path changed while it was written')
      throw refusal('failed', loc, name, 'the site could not write it')
    }
  })
}

/**
 * The content handler: reads the file (bounded: more than `PLACE_UPLOAD_MAX_BYTES` is refused as it streams), writes
 * it, and answers where it was written. Reads with 'data'/'end' and ends its own half, as every content handler must.
 */
export const handleUploadFile: ContentHandler = (stream, params) =>
  new Promise<void>((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    const onData = (chunk: Buffer) => {
      size += chunk.length
      if (size > PLACE_UPLOAD_MAX_BYTES) {
        stream.removeListener('data', onData)
        stream.pause()
        reject(new LocationFileError('too_large', `${METHOD}: the file is larger than an upload may be`))
        setImmediate(() => stream.destroy())
        return
      }
      chunks.push(chunk)
    }
    stream.on('data', onData)
    stream.on('error', reject)
    stream.on('end', () => {
      uploadFile(params, Buffer.concat(chunks))
        .then(result => new Promise<void>(done => stream.end(Buffer.from(JSON.stringify(result), 'utf-8'), () => done())))
        .then(resolve, reject)
    })
  })
