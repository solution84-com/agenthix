/**
 * The one way hq's relay opens a file it serves from hq's own storage (an upload, a conversation's sealed file): by
 * parts already checked, below a folder named by its real path, with no symbolic link anywhere on the way and no hard
 * link to it.
 *
 * The last part is opened with `O_NOFOLLOW`; the real path of what was asked must be exactly what was asked (a link
 * anywhere above it changes it); and the open descriptor must be the very entry now at that path, so a folder swapped
 * for a link between the check and the open is caught. A file with another hard link is refused, as a site refuses
 * one: no path check can tell which of its names is the real one. `O_NONBLOCK` keeps a FIFO from holding the open.
 */
import { constants, realpathSync, statSync, type Stats } from 'node:fs'
import { lstat, open, realpath, type FileHandle } from 'node:fs/promises'
import path from 'node:path'

export type OpenedFile = { handle: FileHandle; stat: Stats }

/** A folder by its real path, or null when it is missing, unreadable or not a folder. */
export function realFolder(given: string): string | null {
  try {
    const root = realpathSync(given)
    return statSync(root).isDirectory() ? root : null
  } catch {
    return null
  }
}

/** Opens `root/segments…` for reading, or null when it is not there or not reachable without a link: the two read the same. */
export async function openWithin(root: string, segments: string[]): Promise<OpenedFile | null> {
  if (segments.length === 0 || segments.some(s => s === '' || s === '.' || s === '..' || s.includes('/') || s.includes('\0'))) return null
  const target = path.join(root, ...segments)
  if (!target.startsWith(root + path.sep)) return null

  let handle: FileHandle
  try {
    handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  } catch {
    return null
  }
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('not a plain file')
    if ((await realpath(target)) !== target) throw new Error('reached through a link')
    const now = await lstat(target)
    if (now.dev !== stat.dev || now.ino !== stat.ino) throw new Error('changed while opened')
    return { handle, stat }
  } catch {
    await handle.close().catch(() => {})
    return null
  }
}
