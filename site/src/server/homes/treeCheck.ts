/**
 * Reads files back on both sides once a project's last copy is made (treeCopy.ts), and compares them: what was copied
 * while work went on is the likeliest to differ. A large file is compared a piece at a time, so that it is seen to go on.
 */
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { closeDir, inDir, lstatIn, openDirPath, openFileIn, type Dir } from '../../agents/runtime/safeTree'

/** So much of a file has one sum. */
export const PIECE = 64 * 1024 * 1024
const CHUNK = 256 * 1024

/** What arrived is not what was sent. */
export class NotTheSame extends Error {
  static as = (at: string) => new NotTheSame(`${at} is not the same as the one it was copied from`)
}

/** `size`: of the whole file. */
export type Check = { t: 'check'; path: string } & ({ link: string } | { size: number; from: number; sha256: string })

/** Of the file's bytes from `from` up to `to`, or up to its end. */
export async function sumOf(handle: fs.FileHandle, from: number, to: number): Promise<string> {
  const sum = createHash('sha256')
  const part = Buffer.alloc(CHUNK)
  for (let done = from; done < to;) {
    const { bytesRead } = await handle.read(part, 0, Math.min(CHUNK, to - done), done)
    if (!bytesRead) break
    sum.update(part.subarray(0, bytesRead))
    done += bytesRead
  }
  return sum.digest('hex')
}

/** `files`: under `top`, each as it is there now. */
export async function sendChecks(top: Dir, files: Iterable<string>, send: (check: Check) => Promise<void>): Promise<void> {
  for (const at of files) {
    const [folder, name] = [path.posix.dirname(at), path.posix.basename(at)]
    const dir = await openDirPath(top, folder)
    if (!dir) throw NotTheSame.as(at)
    try {
      const stat = await lstatIn(dir, name)
      if (stat?.isSymbolicLink()) {
        await send({ t: 'check', path: at, link: await fs.readlink(inDir(dir, name)) })
        continue
      }
      if (!stat?.isFile()) throw NotTheSame.as(at)
      const { handle, stat: { size: its } } = await openFileIn(dir, name, { allowHardLinks: true })
      try {
        const size = Number(its)
        for (let from = 0; from === 0 || from < size; from += PIECE) await send({ t: 'check', path: at, size, from, sha256: await sumOf(handle, from, Math.min(from + PIECE, size)) })
      } finally {
        await handle.close().catch(() => {})
      }
    } finally {
      await closeDir(dir)
    }
  }
}

/** `at`: where the file of that name arrived, in a folder that nothing else writes. */
export async function mustBeAsSent(at: string, check: Check): Promise<void> {
  if ('link' in check) {
    if (await fs.readlink(at).catch(() => null) !== check.link) throw NotTheSame.as(check.path)
    return
  }
  const handle = await fs.open(at, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => { throw NotTheSame.as(check.path) })
  try {
    if ((await handle.stat()).size !== check.size || await sumOf(handle, check.from, Math.min(check.from + PIECE, check.size)) !== check.sha256) throw NotTheSame.as(check.path)
  } finally {
    await handle.close()
  }
}
