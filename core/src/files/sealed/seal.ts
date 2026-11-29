/**
 * Sealing one file of a conversation item and opening it again (format.ts). The writer is hq alone; the reader is hq
 * and hq's relay, which is given a file key or an item key by a ticket and nothing else.
 */
import { isConversationItemPath } from '../conversationFiles.js'
import { fromUtf8, randomBytes, utf8, type Bytes } from '../../host/crypto/webCrypto.js'
import {
  GCM_IV_BYTES, GCM_TAG_BYTES, SEALED_CHUNK_BYTES, SEALED_HEAD_BYTES, SEALED_SALT_BYTES, SealedFileError, aesKey, buildHead,
  chunkNonce, concat, gcmOpen, gcmSeal, readHead, sealedLayout,
} from './format.js'
import { deriveContentKey, deriveFileKey, deriveNamesKey, sealedDiskName } from './keys.js'

/** What a path inside an item is on disk: its file key and the name it is kept under. */
export async function sealedFileOf(itemKey: Bytes, path: string): Promise<{ fileKey: Bytes; diskName: string }> {
  if (!isConversationItemPath(path)) throw new SealedFileError('Not a path inside an item')
  const fileKey = await deriveFileKey(itemKey, path)
  return { fileKey, diskName: await sealedDiskName(fileKey) }
}

async function* asChunks(source: Bytes | AsyncIterable<Bytes> | Iterable<Bytes>): AsyncGenerator<Bytes> {
  if (source instanceof Uint8Array) {
    yield source
    return
  }
  for await (const piece of source as AsyncIterable<Bytes>) yield piece
}

/**
 * The sealed bytes of one file, as they come: the head, then each chunk once it is full and the next has begun, so a
 * last chunk is known as last. A file of any size streams through with one chunk held.
 */
export async function* sealFile(itemKey: Bytes, path: string, source: Bytes | AsyncIterable<Bytes> | Iterable<Bytes>): AsyncGenerator<Bytes> {
  const { fileKey } = await sealedFileOf(itemKey, path)
  const salt = randomBytes(SEALED_SALT_BYTES)
  const nameIv = randomBytes(GCM_IV_BYTES)
  const pathBytes = utf8(path)
  const head = buildHead(salt, GCM_IV_BYTES + pathBytes.length + GCM_TAG_BYTES)
  const nameSealed = await gcmSeal(await aesKey(await deriveNamesKey(itemKey), 'encrypt'), nameIv, head, pathBytes)
  // Every chunk authenticates the whole head, its sealed name included, so no byte before the chunks can change.
  const headBytes = concat(head, nameIv, nameSealed)
  yield headBytes

  const key = await aesKey(await deriveContentKey(fileKey, salt), 'encrypt')
  let index = 0
  let held: Bytes = new Uint8Array(0)
  for await (const piece of asChunks(source)) {
    held = held.length === 0 ? piece.slice() : concat(held, piece)
    while (held.length > SEALED_CHUNK_BYTES) {
      yield await gcmSeal(key, chunkNonce(index++, false), headBytes, held.subarray(0, SEALED_CHUNK_BYTES))
      held = held.slice(SEALED_CHUNK_BYTES)
    }
  }
  yield await gcmSeal(key, chunkNonce(index, true), headBytes, held)
}

/** Reads `length` bytes at `position` of the sealed file; fewer only at its end. */
export type ReadAt = (position: number, length: number) => Promise<Bytes>

export type SealedReader = {
  /** The file's size unsealed: what a browser is told. */
  plainSize: number
  /** The unsealed bytes from `start` to `end`, both included, a chunk at a time; throws on a chunk that does not open. */
  read(start: number, end: number): AsyncGenerator<Bytes>
}

async function headOf(readAt: ReadAt) {
  const start = await readAt(0, SEALED_HEAD_BYTES)
  const nameLength = start.length >= SEALED_HEAD_BYTES ? (start[22] << 8) | start[23] : 0
  const rest = nameLength > 0 ? await readAt(SEALED_HEAD_BYTES, nameLength) : new Uint8Array(0)
  return readHead(start, () => rest)
}

/**
 * Opens a sealed file under its file key. The first chunk is opened before this returns, so a wrong key or a file
 * that is not this one fails here, before anything is answered.
 */
export async function openSealedFile(fileKey: Bytes, readAt: ReadAt, sealedSize: number): Promise<SealedReader> {
  const head = await headOf(readAt)
  const { chunks, plainSize } = sealedLayout(sealedSize, head)
  const key = await aesKey(await deriveContentKey(fileKey, head.salt), 'decrypt')
  const step = head.chunkBytes + GCM_TAG_BYTES
  const headBytes = concat(head.head, head.nameBlock)

  const chunk = async (i: number): Promise<Bytes> => {
    const length = i === chunks - 1 ? sealedSize - head.bodyStart - i * step : step
    const sealed = await readAt(head.bodyStart + i * step, length)
    if (sealed.length !== length) throw new SealedFileError('A sealed file cut short while read')
    return gcmOpen(key, chunkNonce(i, i === chunks - 1), headBytes, sealed)
  }
  const first = await chunk(0)

  return {
    plainSize,
    async *read(start: number, end: number) {
      if (plainSize === 0) return
      if (!(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start <= end && end < plainSize)) {
        throw new SealedFileError('A range outside the file')
      }
      for (let i = Math.floor(start / head.chunkBytes); i <= Math.floor(end / head.chunkBytes); i++) {
        const plain = i === 0 ? first : await chunk(i)
        const from = i * head.chunkBytes
        yield plain.subarray(Math.max(0, start - from), Math.min(plain.length, end - from + 1))
      }
    },
  }
}

/** The path a sealed file was written for, opened under its item's key: how hq lists an item's files. */
export async function readSealedPath(itemKey: Bytes, readAt: ReadAt): Promise<string> {
  const head = await headOf(readAt)
  const key = await aesKey(await deriveNamesKey(itemKey), 'decrypt')
  const plain = await gcmOpen(key, head.nameBlock.subarray(0, GCM_IV_BYTES), head.head, head.nameBlock.subarray(GCM_IV_BYTES))
  let path: string
  try {
    path = fromUtf8(plain)
  } catch {
    throw new SealedFileError('A sealed file whose name does not read')
  }
  if (!isConversationItemPath(path)) throw new SealedFileError('A sealed file whose name is not a path inside an item')
  return path
}
