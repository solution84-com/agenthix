/**
 * The sealed file format of hq's conversation store (format 1). AES-256-GCM in fixed-size chunks, so a range is read
 * by opening only its chunks, as the PDF viewer asks:
 *
 *   magic "AXCF" (4) | format 1 (1) | log2 of the chunk size (1) | salt (16) | name block length (2, big-endian)
 *   | name block: IV (12) + the file's path sealed under the names key + tag (16), the 24 bytes before it as
 *     associated data
 *   | chunk 0 | chunk 1 | …   each its plaintext (the chunk size, the last one 0 to the chunk size) sealed with its tag
 *
 * A chunk's nonce is its index (11 bytes, big-endian) and one byte that is 1 on the last chunk only, under a content key
 * that is new for every write (keys.ts); its associated data is the whole head, the name block included. So a chunk
 * moved, dropped, cut short or taken from another file, or any byte of the head changed, does not open, and an empty
 * file is one last chunk of no bytes.
 */
import { concat, subtle, type Bytes } from '../../host/crypto/webCrypto.js'

export const SEALED_MAGIC = new Uint8Array([0x41, 0x58, 0x43, 0x46])
export const SEALED_FORMAT = 1
export const SEALED_CHUNK_LOG2 = 16
export const SEALED_CHUNK_BYTES = 1 << SEALED_CHUNK_LOG2
export const SEALED_HEAD_BYTES = 24
export const SEALED_SALT_BYTES = 16
export const GCM_IV_BYTES = 12
export const GCM_TAG_BYTES = 16

export class SealedFileError extends Error {}

export type SealedHead = {
  /** The 24 fixed bytes, which the name block authenticates; every chunk authenticates these and the name block. */
  head: Bytes
  salt: Bytes
  chunkBytes: number
  /** Where the first chunk starts: the head and the name block. */
  bodyStart: number
  nameBlock: Bytes
}

export function chunkNonce(index: number, last: boolean): Bytes {
  if (!Number.isSafeInteger(index) || index < 0) throw new SealedFileError('A chunk index out of range')
  const nonce = new Uint8Array(GCM_IV_BYTES)
  let n = index
  for (let i = 10; i >= 0 && n > 0; i--) {
    nonce[i] = n % 256
    n = Math.floor(n / 256)
  }
  nonce[11] = last ? 1 : 0
  return nonce
}

export function buildHead(salt: Bytes, nameBlockLength: number): Bytes {
  if (salt.length !== SEALED_SALT_BYTES || nameBlockLength > 0xffff) throw new SealedFileError('A head out of range')
  const head = new Uint8Array(SEALED_HEAD_BYTES)
  head.set(SEALED_MAGIC, 0)
  head[4] = SEALED_FORMAT
  head[5] = SEALED_CHUNK_LOG2
  head.set(salt, 6)
  head[22] = nameBlockLength >> 8
  head[23] = nameBlockLength & 0xff
  return head
}

/** The head of a sealed file, from its first bytes (at least `SEALED_HEAD_BYTES` and the name block). */
export function readHead(start: Bytes, readNameBlock: (length: number) => Bytes): SealedHead {
  if (start.length < SEALED_HEAD_BYTES) throw new SealedFileError('Not a sealed file: too short')
  for (let i = 0; i < SEALED_MAGIC.length; i++) {
    if (start[i] !== SEALED_MAGIC[i]) throw new SealedFileError('Not a sealed file')
  }
  if (start[4] !== SEALED_FORMAT || start[5] !== SEALED_CHUNK_LOG2) throw new SealedFileError('A sealed format this does not read')
  const head = start.slice(0, SEALED_HEAD_BYTES)
  const nameLength = (head[22] << 8) | head[23]
  if (nameLength < GCM_IV_BYTES + GCM_TAG_BYTES) throw new SealedFileError('A sealed file with no name block')
  const nameBlock = readNameBlock(nameLength)
  if (nameBlock.length !== nameLength) throw new SealedFileError('A sealed file cut short in its head')
  return { head, salt: head.slice(6, 22), chunkBytes: SEALED_CHUNK_BYTES, bodyStart: SEALED_HEAD_BYTES + nameLength, nameBlock }
}

/** How many chunks a sealed file of this size has, and how many bytes it holds unsealed; throws when it is cut short. */
export function sealedLayout(sealedSize: number, head: Pick<SealedHead, 'bodyStart' | 'chunkBytes'>): { chunks: number; plainSize: number } {
  const body = sealedSize - head.bodyStart
  const step = head.chunkBytes + GCM_TAG_BYTES
  if (body < GCM_TAG_BYTES) throw new SealedFileError('A sealed file cut short')
  const chunks = Math.ceil(body / step)
  const last = body - (chunks - 1) * step
  if (last < GCM_TAG_BYTES) throw new SealedFileError('A sealed file cut short')
  return { chunks, plainSize: body - chunks * GCM_TAG_BYTES }
}

export async function aesKey(raw: Bytes, usage: 'encrypt' | 'decrypt') {
  return subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, [usage])
}

export async function gcmSeal(key: Awaited<ReturnType<typeof aesKey>>, iv: Bytes, aad: Bytes, plain: Bytes): Promise<Bytes> {
  return new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, plain))
}

/** Throws `SealedFileError` when the bytes do not open under this key: a wrong key and a changed byte read the same. */
export async function gcmOpen(key: Awaited<ReturnType<typeof aesKey>>, iv: Bytes, aad: Bytes, sealed: Bytes): Promise<Bytes> {
  try {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, sealed))
  } catch {
    throw new SealedFileError('A sealed file that does not open with this key')
  }
}

export { concat }
