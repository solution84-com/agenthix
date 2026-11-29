/**
 * The copy-in rule's checks that need no disk (storage spec section 10, adr-0199): what the platform takes from a
 * folder an agent can write, or from what is sent in, before writing it into a protected place. A path is held
 * to one plain form and each copy to its caps; the site's walk (`site/src/server/storage/copyIn.ts`) adds what only
 * the disk can tell, links and special files. A copy that breaks any rule is refused whole, naming the entry and why.
 */

/** The largest one file a copy takes, in bytes. */
export const COPY_IN_MAX_FILE_BYTES = 25 * 1024 * 1024

/** The most files one copy takes. */
export const COPY_IN_MAX_FILES = 1000

/** The most bytes one copy takes in all: what the site holds while it checks a copy before writing any of it. */
export const COPY_IN_MAX_TOTAL_BYTES = 100 * 1024 * 1024

/** The longest path inside a copy, in characters, and the most folders deep. */
export const COPY_IN_MAX_PATH_CHARS = 1024
export const COPY_IN_MAX_DEPTH = 32

/** The longest one part of a path, in bytes as UTF-8: what file systems allow. */
const MAX_PART_BYTES = 255

export type CopyInRefusalReason =
  | 'symbolic_link'
  | 'hard_link'
  | 'not_a_file'
  | 'bad_path'
  | 'too_large'
  | 'too_many'
  | 'twice'
  | 'changed'

/** Why a copy was refused, with the entry it met: the copy's own relative path, never a path on a machine's disk. */
export type CopyInRefusal = { entry: string; reason: CopyInRefusalReason; detail: string }

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/

/** One part of a path: a plain name. Not `.` or `..`, no separator or backslash, no control character, NFC. */
export function isCopyInName(name: string): boolean {
  return name.length > 0 && name !== '.' && name !== '..' && !name.includes('/') && !name.includes('\\')
    && !CONTROL.test(name) && name.normalize('NFC') === name && new TextEncoder().encode(name).length <= MAX_PART_BYTES
}

/**
 * Why `p` may not be a path inside a copy; null when it may. A path is relative and already normalised: parts joined
 * by single slashes, every part a plain name, so no `..`, no absolute path, no drive letter (`C:`), no NUL, within the
 * length and depth limits.
 */
export function copyInPathProblem(p: unknown): string | null {
  if (typeof p !== 'string' || p.length === 0) return 'a path is required'
  if (p.length > COPY_IN_MAX_PATH_CHARS) return `the path is longer than ${COPY_IN_MAX_PATH_CHARS} characters`
  if (p.startsWith('/') || p.startsWith('\\')) return 'the path is absolute'
  if (/^[A-Za-z]:/.test(p)) return 'the path names a drive'
  const parts = p.split('/')
  if (parts.length > COPY_IN_MAX_DEPTH) return `the path is more than ${COPY_IN_MAX_DEPTH} folders deep`
  if (parts.some(part => part === '..')) return 'the path steps out of its folder'
  if (!parts.every(isCopyInName)) return 'a part of the path is not a plain name'
  return null
}

/** What one file of a copy weighs before its bytes are read: its path and size. */
export type CopyInEntry = { path: string; size: number }

/**
 * The first rule a list of files breaks, or null: each path as `copyInPathProblem` says, each file within
 * `COPY_IN_MAX_FILE_BYTES`, at most `COPY_IN_MAX_FILES` files and `COPY_IN_MAX_TOTAL_BYTES` in all, and no path
 * twice or both a file and a folder of another file. For paths and sizes sent in, and for what the walk read.
 */
export function copyInListRefusal(entries: readonly CopyInEntry[]): CopyInRefusal | null {
  if (entries.length > COPY_IN_MAX_FILES) {
    return { entry: '', reason: 'too_many', detail: `more than ${COPY_IN_MAX_FILES} files` }
  }
  const files = new Set<string>()
  const folders = new Set<string>()
  let total = 0
  for (const e of entries) {
    const problem = copyInPathProblem(e.path)
    if (problem) return { entry: typeof e.path === 'string' ? e.path : '', reason: 'bad_path', detail: problem }
    if (!Number.isSafeInteger(e.size) || e.size < 0) return { entry: e.path, reason: 'bad_path', detail: 'the size is not a number of bytes' }
    if (e.size > COPY_IN_MAX_FILE_BYTES) {
      return { entry: e.path, reason: 'too_large', detail: `larger than ${COPY_IN_MAX_FILE_BYTES} bytes` }
    }
    total += e.size
    if (total > COPY_IN_MAX_TOTAL_BYTES) {
      return { entry: e.path, reason: 'too_large', detail: `the copy is larger than ${COPY_IN_MAX_TOTAL_BYTES} bytes in all` }
    }
    if (files.has(e.path) || folders.has(e.path)) return { entry: e.path, reason: 'twice', detail: 'the path is there twice' }
    const parts = e.path.split('/')
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join('/')
      if (files.has(folder)) return { entry: e.path, reason: 'twice', detail: `${folder} is both a file and a folder` }
      folders.add(folder)
    }
    files.add(e.path)
  }
  return null
}
