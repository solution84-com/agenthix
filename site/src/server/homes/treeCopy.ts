/**
 * Copies a project's folders from the machine that keeps them to another (moveHome.ts): once while work goes on, and
 * once more when nothing writes, when only what changed since is sent. One way: whoever sends knows what it sent, and
 * says of every folder which names are in it, so whoever receives removes the rest. Of every file it says what it read,
 * and whoever receives reads it back from its own disk: a copy that is not the same, or not whole, is no copy. At the
 * end of the last copy, what changed since the first is read once more on both sides (treeCheck.ts).
 *
 * What is sent was written by agents, and may change while it is read, so it is read through open folders and no link
 * is ever followed (safeTree.ts). It is received where no container writes.
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { closeDir, inDir, isPlainName, lstatIn, namesIn, openChildDir, openDirPath, openFileIn, openRoot, type Dir } from '../../agents/runtime/safeTree'
import { mustBeAsSent, NotTheSame, PIECE, sendChecks, sumOf, type Check } from './treeCheck'

type Frame =
  /** First: every folder that is sent, under the Site's root. */
  | { t: 'folders'; folders: string[] }
  | { t: 'dir'; path: string; mode: number; names: string[] }
  | { t: 'link'; path: string; to: string }
  /** Its bytes follow. */
  | { t: 'file'; path: string; mode: number; size: number; mtimeMs: number }
  /** After each piece of a file's bytes: what they were. */
  | { t: 'sum'; sha256: string }
  /** Named in its folder, and not sent: it went meanwhile, or is nothing that can be copied, as a socket. */
  | { t: 'absent'; path: string }
  /** After all files. */
  | Check
  | { t: 'end' }

/** Written one at a time, each once the last was taken. */
export type Sink = (bytes: Buffer) => Promise<void>

/** What was sent of each file, by path; the next copy leaves out what is still so. */
export type Sent = Map<string, string>
/**
 * `changed`: the files sent since it was last emptied that are still there. `last`: they are read back too.
 */
export type Since = { changed: Set<string>; last: boolean }

const run = promisify(execFile)

const CHUNK = 256 * 1024
const AT_ONCE = 16
/** A file that changed this shortly before it was read may change again within the same tick of its disk's clock. */
const SETTLED_MS = 2_000
const LARGEST_FRAME = 256 * 1024 * 1024

export class CannotCopy extends Error {}

const send = (sink: Sink, frame: Frame): Promise<void> => {
  const text = Buffer.from(JSON.stringify(frame))
  const length = Buffer.alloc(4)
  length.writeUInt32BE(text.length)
  return sink(Buffer.concat([length, text]))
}

type Stat = NonNullable<Awaited<ReturnType<typeof lstatIn>>>
/** `ctime` can't be set by a program, so a change is seen whatever else was made to look the same. */
const printOf = (s: Stat) => `${s.ino} ${s.size} ${s.mode} ${s.ctimeNs}`

export async function sendTrees(root: string, folders: readonly string[], sent: Sent, sink: Sink, { changed, last }: Since = { changed: new Set(), last: false }): Promise<void> {
  const top = await openRoot(root)
  const before = new Map(sent)
  const changedBefore = new Set(changed)
  sent.clear()
  changed.clear()
  const remember = (at: string, stat: Stat) => { if (Number(stat.ctimeMs) < Date.now() - SETTLED_MS) sent.set(at, printOf(stat)) }

  const file = async (dir: Dir, name: string, at: string) => {
    const opened = await openFileIn(dir, name, { allowHardLinks: true }).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return null
      throw err
    })
    if (!opened) return send(sink, { t: 'absent', path: at })
    const { handle, stat } = opened
    try {
      const size = Number(stat.size)
      changed.add(at)
      await send(sink, { t: 'file', path: at, mode: Number(stat.mode) & 0o777, size, mtimeMs: Number(stat.mtimeNs) / 1e6 })
      let done = 0
      do {
        const sum = createHash('sha256')
        for (const end = Math.min(done + PIECE, size); done < end;) {
          const part = Buffer.alloc(Math.min(CHUNK, end - done))
          const { bytesRead } = await handle.read(part, 0, part.length, done)
          // It became shorter meanwhile: what was announced is filled up, and it is sent again next time.
          const its = bytesRead ? part.subarray(0, bytesRead) : part
          sum.update(its)
          await sink(its)
          done += its.length
        }
        await send(sink, { t: 'sum', sha256: sum.digest('hex') })
      } while (done < size)
      if (printOf(await handle.stat({ bigint: true })) === printOf(stat)) remember(at, stat)
    } finally {
      await handle.close().catch(() => {})
    }
  }

  const folder = async (dir: Dir, at: string): Promise<void> => {
    const names = await namesIn(dir)
    // One whose bytes are no text would be looked for under another name, and be left behind without a word.
    const unreadable = names.find(n => n.includes('\uFFFD'))
    if (unreadable !== undefined) throw new CannotCopy(`${at} has a file whose name can't be read`)
    await send(sink, { t: 'dir', path: at, mode: Number((await dir.handle.stat()).mode) & 0o777, names })
    for (let i = 0; i < names.length; i += AT_ONCE) {
      const some = names.slice(i, i + AT_ONCE)
      const stats = await Promise.all(some.map(name => lstatIn(dir, name)))
      for (const [j, stat] of stats.entries()) {
        const [name, its] = [some[j]!, `${at}/${some[j]!}`]
        if (!stat) {
          await send(sink, { t: 'absent', path: its })
          continue
        }
        if (stat.isDirectory()) {
          const child = await openChildDir(dir, name)
          if (!child) {
            await send(sink, { t: 'absent', path: its })
            continue
          }
          try {
            await folder(child, its)
          } finally {
            await closeDir(child)
          }
        } else if (before.get(its) === printOf(stat)) {
          sent.set(its, printOf(stat))
          if (changedBefore.has(its)) changed.add(its)
        } else if (stat.isSymbolicLink()) {
          changed.add(its)
          await send(sink, { t: 'link', path: its, to: await fs.readlink(inDir(dir, name)) })
          remember(its, stat)
        } else if (stat.isFile()) await file(dir, name, its)
        else await send(sink, { t: 'absent', path: its })
      }
    }
  }

  try {
    const there: { at: string; dir: Dir }[] = []
    try {
      for (const at of folders) {
        const dir = await openDirPath(top, at)
        if (dir) there.push({ at, dir })
      }
      await send(sink, { t: 'folders', folders: there.map(f => f.at) })
      for (const { at, dir } of there) await folder(dir, at)
    } finally {
      for (const { dir } of there) await closeDir(dir)
    }
    if (last) await sendChecks(top, changed, check => send(sink, check))
    await send(sink, { t: 'end' })
  } finally {
    await closeDir(top)
  }
}

/** Reads exactly what is asked of a stream's bytes, however they come. */
function reader(from: AsyncIterable<Buffer>) {
  const parts = from[Symbol.asyncIterator]()
  let held: Buffer = Buffer.alloc(0)
  /** At most `most` bytes, as they come; never none. */
  const some = async (most: number): Promise<Buffer> => {
    while (!held.length) {
      const next = await parts.next()
      if (next.done) throw new Error('The copy ended before it was whole')
      held = next.value
    }
    const part = held.subarray(0, most)
    held = held.subarray(part.length)
    return part
  }
  const exactly = async (length: number): Promise<Buffer> => {
    const got: Buffer[] = []
    for (let left = length; left > 0;) {
      const part = await some(left)
      got.push(part)
      left -= part.length
    }
    return Buffer.concat(got)
  }
  return { some, exactly }
}

const kindOf = (s: Awaited<ReturnType<typeof fs.lstat>> | null) => (!s ? null : s.isDirectory() ? 'dir' : s.isFile() ? 'file' : 'other')

/**
 * Receives into `into`, which nothing else writes, below `allowed` alone. `last`: folders are given the modes they had,
 * which may close them to writing, so only when nothing more is to come, and everything their folders name must be there.
 */
export async function receiveTrees(from: AsyncIterable<Buffer>, into: string, allowed: (folder: string) => boolean, last: boolean): Promise<string[]> {
  const { some, exactly } = reader(from)
  const next = async (): Promise<Frame> => {
    const length = (await exactly(4)).readUInt32BE()
    if (length > LARGEST_FRAME) throw new Error('The copy does not read')
    return JSON.parse((await exactly(length)).toString('utf8')) as Frame
  }
  let folders: string[] | null = null
  const made = new Map<string, number>()
  const named = new Map<string, Set<string>>()
  /** Only below a folder this copy has named, so nothing on the way to it is a link. */
  const placeOf = (at: string, isDir: boolean): string => {
    const parts = at.split('/')
    if (!parts.every(isPlainName)) throw new Error('A name in the copy is not a plain one')
    if (!made.has(parts.slice(0, -1).join('/')) && !(isDir && folders?.includes(at))) throw new Error('The copy names a file outside its folders')
    return path.join(into, ...parts)
  }
  const there = (at: string) => fs.lstat(at).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null
    throw err
  })
  for (;;) {
    const frame = await next()
    switch (frame.t) {
      case 'folders': {
        if (!frame.folders.every(f => f.split('/').every(isPlainName) && allowed(f))) throw new Error('The copy names a folder that is not to be copied')
        await dropOthers(into, frame.folders)
        for (const at of frame.folders) await fs.mkdir(path.dirname(path.join(into, at)), { recursive: true, mode: 0o700 })
        folders = frame.folders
        break
      }
      case 'dir': {
        const at = placeOf(frame.path, true)
        const kind = kindOf(await there(at))
        if (kind && kind !== 'dir') await fs.rm(at)
        if (kind !== 'dir') await fs.mkdir(at, { mode: 0o700 })
        else await fs.chmod(at, 0o700)
        made.set(frame.path, frame.mode)
        const names = new Set(frame.names)
        named.set(frame.path, names)
        for (const name of await fs.readdir(at)) if (!names.has(name)) await removeTree(path.join(at, name))
        break
      }
      case 'sum': throw new Error('The copy does not read')
      case 'link': {
        const at = placeOf(frame.path, false)
        await removeTree(at)
        await fs.symlink(frame.to, at)
        break
      }
      case 'file': {
        const at = placeOf(frame.path, false)
        await removeTree(at)
        const handle = await fs.open(at, 'wx+', 0o600)
        try {
          let done = 0
          do {
            const from = done
            for (const end = Math.min(done + PIECE, frame.size); done < end;) {
              const part = await some(end - done)
              await handle.writeFile(part)
              done += part.length
            }
            const sum = await next()
            if (sum.t !== 'sum' || sum.sha256 !== await sumOf(handle, from, done)) throw NotTheSame.as(frame.path)
          } while (done < frame.size)
          await handle.chmod(frame.mode)
          await handle.utimes(frame.mtimeMs / 1000, frame.mtimeMs / 1000)
          // The other copy is removed soon after the last, so this one must outlast a power cut by then.
          await handle.sync()
        } finally {
          await handle.close()
        }
        break
      }
      case 'absent': {
        await removeTree(placeOf(frame.path, false))
        named.get(path.posix.dirname(frame.path))?.delete(path.posix.basename(frame.path))
        break
      }
      case 'check': {
        await mustBeAsSent(placeOf(frame.path, false), frame)
        break
      }
      case 'end': {
        if (!folders) throw new Error('The copy does not read')
        if (!last) return folders
        for (const [at, names] of named) {
          const here = new Set(await fs.readdir(path.join(into, at)))
          const missing = [...names].find(name => !here.has(name))
          if (missing !== undefined) throw new NotTheSame(`${at}/${missing} did not arrive`)
        }
        // The deepest first: one closed to writing can still be left, but not entered by a name below it to be changed.
        for (const [at, mode] of [...made].reverse()) await fs.chmod(path.join(into, at), mode)
        // The whole disk at once: a folder at a time takes most of a minute for a project of 50,000 folders, whose files wait.
        await run('sync', ['-f', into])
        return folders
      }
    }
  }
}

/**
 * Removes a folder nothing else writes, with all in it: a folder that was closed to writing too, which agents' tools
 * leave (`fs.rm` stops at one). A link is removed itself.
 */
export async function removeTree(at: string): Promise<void> {
  const stat = await fs.lstat(at).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null
    throw err
  })
  if (!stat) return
  if (!stat.isDirectory()) return fs.rm(at, { force: true })
  if ((stat.mode & 0o700) !== 0o700) await fs.chmod(at, 0o700)
  for (const name of await fs.readdir(at)) await removeTree(path.join(at, name))
  await fs.rmdir(at)
}

/** What an earlier copy left of a folder that is no longer sent. */
async function dropOthers(into: string, folders: readonly string[]): Promise<void> {
  const look = async (at: string): Promise<void> => {
    if (folders.includes(at)) return
    if (at && !folders.some(f => f.startsWith(`${at}/`))) return removeTree(path.join(into, at))
    for (const name of await fs.readdir(path.join(into, at)).catch(() => [])) await look(at ? `${at}/${name}` : name)
  }
  await look('')
}
