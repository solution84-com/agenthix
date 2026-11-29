/**
 * Writing and reading a conversation's files (adr-0200, storage spec section 3): the one module that does either.
 *
 * - **Written only by hq, always new**: each file is created with an exclusive create, never following a link, from
 *   bytes hq holds, sealed as they stream (core's `sealed-files`). Nothing is renamed, moved or linked into place, so
 *   no agent keeps a handle on what was published or sent, and a name already taken is refused, never overwritten.
 * - **Sealed at rest**: under a key per file derived from the item's key, which is wrapped by hq's data key
 *   (itemKeys.ts). A file's name on disk is derived from its key, so the store holds no name anyone gave.
 */
import { constants } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileVersion, isConversationItemPath } from '@agenthix/core'
import {
  SEALED_DISK_NAME, openSealedFile, readSealedPath, sealFile, sealedFileOf, type ReadAt, type SealedReader,
} from '@agenthix/core/sealed-files'
import { ConversationStoreError, itemParts, storeFolder, type ConversationItem } from './folders'
import { itemKeyMadeIfNew, itemKeyOf, itemVersionOf } from './itemKeys'

const WRITE_NEW = constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW

export type StoredFileFacts = { size: number; version: string }

function requirePath(filePath: string): void {
  if (!isConversationItemPath(filePath)) throw new ConversationStoreError('invalid', 'Not a path inside an item')
}

/**
 * Writes one file of an item, sealed, as a new file; refused with `exists` when the item already has a file at that
 * path. A write that fails part-way leaves nothing behind.
 */
export async function writeConversationFile(
  item: ConversationItem, filePath: string, content: Uint8Array | AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
): Promise<StoredFileFacts> {
  requirePath(filePath)
  const dir = (await storeFolder(itemParts(item), true)) as string
  const itemKey = await itemKeyMadeIfNew(item, dir)
  const { diskName } = await sealedFileOf(itemKey, filePath)
  const target = path.join(dir, diskName)
  let handle: fs.FileHandle
  try {
    handle = await fs.open(target, WRITE_NEW, 0o644)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new ConversationStoreError('exists', 'The item already has a file at this path')
    throw err
  }
  let plain = 0
  try {
    async function* counted(): AsyncGenerator<Uint8Array> {
      if (content instanceof Uint8Array) {
        plain += content.length
        yield content
        return
      }
      for await (const piece of content as AsyncIterable<Uint8Array>) {
        plain += piece.length
        yield piece
      }
    }
    for await (const sealed of sealFile(itemKey, filePath, counted())) await handle.write(sealed)
    await handle.sync()
    const stat = await handle.stat()
    await handle.close()
    return { size: plain, version: fileVersion(plain, stat.mtimeMs) }
  } catch (err) {
    await handle.close().catch(() => {})
    await fs.unlink(target).catch(() => {})
    throw err
  }
}

/** One sealed file opened for hq to read, with its facts; the caller closes it. */
export type OpenedConversationFile = StoredFileFacts & { reader: SealedReader; close(): Promise<void> }

async function openDisk(dir: string, diskName: string): Promise<{ handle: fs.FileHandle; size: number; mtimeMs: number } | null> {
  let handle: fs.FileHandle
  try {
    handle = await fs.open(path.join(dir, diskName), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  } catch {
    return null
  }
  const stat = await handle.stat()
  if (!stat.isFile() || stat.nlink !== 1) {
    await handle.close()
    return null
  }
  return { handle, size: stat.size, mtimeMs: stat.mtimeMs }
}

function readerAt(handle: fs.FileHandle): ReadAt {
  return async (position, length) => {
    const buf = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buf, 0, length, position)
    return new Uint8Array(buf.buffer, buf.byteOffset, bytesRead)
  }
}

/** Opens one file of an item for hq itself (a copy to a place, a picture for a model); null when it is not there. */
export async function openConversationFile(item: ConversationItem, filePath: string): Promise<OpenedConversationFile | null> {
  requirePath(filePath)
  const dir = await storeFolder(itemParts(item), false)
  if (!dir) return null
  const itemKey = await itemKeyOf(item, dir)
  if (!itemKey) return null
  const { fileKey, diskName } = await sealedFileOf(itemKey, filePath)
  const disk = await openDisk(dir, diskName)
  if (!disk) return null
  try {
    const reader = await openSealedFile(fileKey, readerAt(disk.handle), disk.size)
    return {
      reader, size: reader.plainSize, version: fileVersion(reader.plainSize, disk.mtimeMs),
      close: () => disk.handle.close(),
    }
  } catch {
    await disk.handle.close()
    throw new ConversationStoreError('unreadable', 'A file of the conversation store does not open with its key')
  }
}

/** A whole file's bytes, unsealed: for small files hq reads at once. */
export async function readConversationFile(item: ConversationItem, filePath: string): Promise<Uint8Array | null> {
  const opened = await openConversationFile(item, filePath)
  if (!opened) return null
  try {
    const out = new Uint8Array(opened.size)
    let o = 0
    if (opened.size > 0) {
      for await (const piece of opened.reader.read(0, opened.size - 1)) {
        out.set(piece, o)
        o += piece.length
      }
    }
    return out
  } finally {
    await opened.close()
  }
}

/** A file's size and version (what a ticket for it carries), or null when it is not there. */
export async function conversationFileFacts(item: ConversationItem, filePath: string): Promise<StoredFileFacts | null> {
  const opened = await openConversationFile(item, filePath)
  if (!opened) return null
  await opened.close()
  return { size: opened.size, version: opened.version }
}

/** An item folder's version (what a folder ticket carries), or null when the item has no folder or key. */
export async function conversationItemVersion(item: ConversationItem): Promise<string | null> {
  const dir = await storeFolder(itemParts(item), false)
  return dir ? itemVersionOf(dir) : null
}

/**
 * The paths of an item's files, as published, read from each file's sealed name. A file whose name does not open,
 * or that is not at the name its path gives, is left out: it is not one hq wrote there.
 */
export async function listConversationItemFiles(item: ConversationItem): Promise<string[]> {
  const dir = await storeFolder(itemParts(item), false)
  if (!dir) return []
  const itemKey = await itemKeyOf(item, dir)
  if (!itemKey) return []
  const paths: string[] = []
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !SEALED_DISK_NAME.test(entry.name)) continue
    const disk = await openDisk(dir, entry.name)
    if (!disk) continue
    try {
      const filePath = await readSealedPath(itemKey, readerAt(disk.handle))
      if ((await sealedFileOf(itemKey, filePath)).diskName === entry.name) paths.push(filePath)
    } catch {
      // Not a file hq sealed for this item.
    } finally {
      await disk.handle.close()
    }
  }
  return paths.sort()
}
