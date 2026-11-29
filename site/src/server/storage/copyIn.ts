/**
 * The copy-in rule (storage spec section 10, adr-0199): the one way the site takes files out of a folder an agent can
 * write, or from what is sent in, to put them in a protected place.
 *
 * - **Read through the walk** (`readCopyIn`): from a root no container can change, one open folder at a time
 *   (`safeTree.ts`), never following a link. A symbolic link anywhere, a file with a second hard link wherever its
 *   other name is, and anything that is neither a folder nor a regular file is refused, not skipped. Each file's bytes
 *   are read from the descriptor that was checked, and no more than the cap allows are read.
 * - **Refuse whole.** Every entry is read and checked before anything is written; the first refused entry refuses the
 *   copy, naming the entry (by its path inside the copy, never a path on this disk) and why.
 * - **Write new** (`writeCopyIn`): files made fresh (`wx`) through open folders of the destination, never renamed,
 *   moved or hard-linked into place; a name already there refuses the copy, and what this copy had written is removed.
 *
 * The path and cap checks themselves are core's (`copyInPathProblem`, `copyInListRefusal`), so what is sent in is
 * held to the same rules as what the walk read.
 */
import fs from 'node:fs/promises'
import {
  COPY_IN_MAX_DEPTH, COPY_IN_MAX_FILE_BYTES, COPY_IN_MAX_FILES, COPY_IN_MAX_PATH_CHARS, COPY_IN_MAX_TOTAL_BYTES,
  copyInListRefusal, isCopyInName,
  type CopyInRefusal, type CopyInRefusalReason,
} from '@agenthix/core'
import {
  closeDir, confirmDir, inDir, LinkRefused, lstatIn, namesIn, openChildDir, openDirPath, openFileIn, openRoot,
  type Dir, type TreeRoot,
} from '../../agents/runtime/safeTree'

export class CopyInRefused extends Error {
  constructor(readonly refusal: CopyInRefusal) {
    super(`${refusal.entry || 'the copy'}: ${refusal.detail}. Nothing was copied.`)
  }
}

export type CopyInFile = { path: string; bytes: Buffer }

const refused = (entry: string, reason: CopyInRefusalReason, detail: string): CopyInRefused =>
  new CopyInRefused({ entry, reason, detail })

function fromLink(err: unknown, entry: string): never {
  if (err instanceof LinkRefused) {
    throw err.linkKind === 'hard'
      ? refused(entry, 'hard_link', 'a file with a second hard link')
      : err.linkKind === 'symbolic'
        ? refused(entry, 'symbolic_link', 'a symbolic link, or a folder that changed while it was read')
        : refused(entry, 'not_a_file', 'not a folder')
  }
  throw err
}

/**
 * Every regular file under `root`, read by the walk and checked, or `CopyInRefused` at the first entry that breaks the
 * rule. `root` is a path only the site can change, or a folder below a place's `container/` (`{ base, rel }`), reached
 * through open folders from it. A missing root reads as no files.
 */
export async function readCopyIn(root: TreeRoot): Promise<CopyInFile[]> {
  let top: Dir
  try {
    top = await openRoot(root)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
    fromLink(err, '')
  }
  const state = { files: [] as CopyInFile[], total: 0, folders: 0 }
  try {
    await walk(top, '', state)
  } finally {
    await closeDir(top)
  }
  const refusal = copyInListRefusal(state.files.map(f => ({ path: f.path, size: f.bytes.length })))
  if (refusal) throw new CopyInRefused(refusal)
  return state.files
}

type WalkState = { files: CopyInFile[]; total: number; folders: number }

/**
 * Every entry is held to the path limits before anything is opened under it, and folders count toward a cap of their
 * own, so a deep or wide tree of empty folders is refused before it holds a descriptor per level.
 */
async function walk(dir: Dir, prefix: string, state: WalkState): Promise<void> {
  for (const name of await namesIn(dir)) {
    const rel = prefix ? `${prefix}/${name}` : name
    if (!isCopyInName(name)) throw refused(rel, 'bad_path', 'a part of the path is not a plain name')
    if (rel.length > COPY_IN_MAX_PATH_CHARS) throw refused(rel, 'bad_path', `the path is longer than ${COPY_IN_MAX_PATH_CHARS} characters`)
    const entry = await lstatIn(dir, name)
    if (!entry) throw refused(rel, 'changed', 'it went away while it was read')
    if (entry.isSymbolicLink()) throw refused(rel, 'symbolic_link', 'a symbolic link')
    if (entry.isDirectory()) {
      // A file inside this folder would be one level deeper still.
      if (rel.split('/').length >= COPY_IN_MAX_DEPTH) throw refused(rel, 'bad_path', `more than ${COPY_IN_MAX_DEPTH} folders deep`)
      if (++state.folders > COPY_IN_MAX_FILES) throw refused(rel, 'too_many', `more than ${COPY_IN_MAX_FILES} folders`)
      const child = await openChildDir(dir, name).catch(err => fromLink(err, rel))
      if (!child) throw refused(rel, 'changed', 'it went away while it was read')
      try {
        await walk(child, rel, state)
      } finally {
        await closeDir(child)
      }
    } else if (entry.isFile()) {
      if (state.files.length >= COPY_IN_MAX_FILES) throw refused(rel, 'too_many', `more than ${COPY_IN_MAX_FILES} files`)
      const bytes = await readCapped(dir, name, rel, COPY_IN_MAX_TOTAL_BYTES - state.total)
      state.total += bytes.length
      state.files.push({ path: rel, bytes })
    } else {
      throw refused(rel, 'not_a_file', 'neither a folder nor a regular file')
    }
  }
}

/** The file's bytes, read from its checked descriptor; refused once more than the cap has been read, whatever its size said. */
async function readCapped(dir: Dir, name: string, rel: string, roomLeft: number): Promise<Buffer> {
  const { handle } = await openFileIn(dir, name).catch(err => fromLink(err, rel))
  try {
    const cap = Math.min(COPY_IN_MAX_FILE_BYTES, roomLeft)
    const chunks: Buffer[] = []
    let read = 0
    const buf = Buffer.alloc(64 * 1024)
    for (;;) {
      const { bytesRead } = await handle.read(buf, 0, buf.length, null)
      if (bytesRead === 0) break
      read += bytesRead
      if (read > cap) {
        throw cap < COPY_IN_MAX_FILE_BYTES
          ? refused(rel, 'too_large', `the copy is larger than ${COPY_IN_MAX_TOTAL_BYTES} bytes in all`)
          : refused(rel, 'too_large', `larger than ${COPY_IN_MAX_FILE_BYTES} bytes`)
      }
      chunks.push(Buffer.from(buf.subarray(0, bytesRead)))
    }
    await confirmDir(dir)
    return Buffer.concat(chunks)
  } finally {
    await handle.close().catch(() => {})
  }
}

/**
 * Writes `files` as new files under the open folder `dest`, after checking the whole list (`copyInListRefusal`), so a
 * refused entry writes nothing. Folders are made where missing and opened without following a link; each file is
 * made fresh, so a name already there, or a link at it, refuses the copy, and the files this call wrote are removed.
 */
export async function writeCopyIn(dest: Dir, files: readonly CopyInFile[]): Promise<void> {
  const refusal = copyInListRefusal(files.map(f => ({ path: f.path, size: f.bytes.length })))
  if (refusal) throw new CopyInRefused(refusal)
  const written: { parent: string; name: string }[] = []
  try {
    for (const f of files) {
      const parts = f.path.split('/')
      const name = parts.pop()!
      let parent: Dir | null = dest
      if (parts.length) {
        parent = await openDirPath(dest, parts.join('/'), { create: true }).catch(err => fromLink(err, f.path))
        if (!parent) throw refused(f.path, 'changed', 'its folder could not be made')
      }
      try {
        await fs.writeFile(inDir(parent, name), f.bytes, { flag: 'wx', mode: 0o644 }).catch((err: NodeJS.ErrnoException) => {
          if (err.code === 'EEXIST') throw refused(f.path, 'twice', 'something is already there under that name')
          throw err
        })
        await confirmDir(parent)
        written.push({ parent: parts.join('/'), name })
      } finally {
        await closeDir(parent, dest)
      }
    }
  } catch (err) {
    await removeWritten(dest, written)
    throw err
  }
}

async function removeWritten(dest: Dir, written: readonly { parent: string; name: string }[]): Promise<void> {
  for (const w of written) {
    const parent = w.parent ? await openDirPath(dest, w.parent).catch(() => null) : dest
    if (!parent) continue
    try {
      const entry = await lstatIn(parent, w.name).catch(() => null)
      if (entry?.isFile()) await fs.unlink(inDir(parent, w.name)).catch(() => {})
    } finally {
      await closeDir(parent, dest)
    }
  }
}
