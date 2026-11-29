import { describe, expect, it } from 'vitest'
import { randomBytes as random64k, utf8 } from '../../host/crypto/webCrypto.js'

/** The platform gives at most 64 KiB of random bytes at once. */
function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i += 65536) out.set(random64k(Math.min(65536, n - i)), i)
  return out
}
import { conversationItemPathFromUrl, isConversationItemPath, isConversationStoreId, readConversationFileRef } from '../conversationFiles.js'
import {
  SEALED_CHUNK_BYTES, SEALED_DISK_NAME, SealedFileError, openSealedFile, openTicketKey, readSealedPath, sealFile, sealTicketKey,
  sealedFileOf, type ReadAt,
} from '../sealed/index.js'

async function sealed(itemKey: Uint8Array, path: string, plain: Uint8Array | Uint8Array[]): Promise<Uint8Array> {
  const parts: Uint8Array[] = []
  for await (const p of sealFile(itemKey, path, Array.isArray(plain) ? plain : plain)) parts.push(p)
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}
const readerOf = (bytes: Uint8Array): ReadAt => async (pos, len) => bytes.slice(pos, pos + len)
async function unseal(fileKey: Uint8Array, bytes: Uint8Array, start?: number, end?: number): Promise<Uint8Array> {
  const reader = await openSealedFile(fileKey, readerOf(bytes), bytes.length)
  const parts: number[] = []
  if (reader.plainSize > 0) for await (const p of reader.read(start ?? 0, end ?? reader.plainSize - 1)) parts.push(...p)
  return new Uint8Array(parts)
}
const indexOf = (hay: Uint8Array, needle: Uint8Array) => Buffer.from(hay).indexOf(Buffer.from(needle))

describe('a sealed conversation file @SC-2269', () => {
  const itemKey = randomBytes(32)

  it('opens to exactly its bytes at every size around a chunk', async () => {
    for (const size of [0, 1, SEALED_CHUNK_BYTES - 1, SEALED_CHUNK_BYTES, SEALED_CHUNK_BYTES + 1, 3 * SEALED_CHUNK_BYTES + 7]) {
      const plain = randomBytes(size)
      const { fileKey } = await sealedFileOf(itemKey, 'a/b.bin')
      const bytes = await sealed(itemKey, 'a/b.bin', [plain.subarray(0, size >> 1), plain.subarray(size >> 1)])
      expect((await openSealedFile(fileKey, readerOf(bytes), bytes.length)).plainSize).toBe(size)
      expect(Buffer.from(await unseal(fileKey, bytes)).equals(Buffer.from(plain)), String(size)).toBe(true)
    }
  })

  it('reads any range by its chunks', async () => {
    const plain = randomBytes(3 * SEALED_CHUNK_BYTES + 100)
    const { fileKey } = await sealedFileOf(itemKey, 'doc.pdf')
    const bytes = await sealed(itemKey, 'doc.pdf', plain)
    for (const [s, e] of [[0, 0], [10, 20], [SEALED_CHUNK_BYTES - 5, SEALED_CHUNK_BYTES + 5], [100, plain.length - 1]]) {
      expect(Buffer.from(await unseal(fileKey, bytes, s, e)).equals(Buffer.from(plain.subarray(s, e + 1)))).toBe(true)
    }
  })

  it('holds no readable trace of its contents or its name', async () => {
    const words = utf8('the quarterly layoff list, confidential')
    const bytes = await sealed(itemKey, 'layoffs.txt', words)
    expect(indexOf(bytes, words)).toBe(-1)
    expect(indexOf(bytes, utf8('layoffs'))).toBe(-1)
    const { diskName } = await sealedFileOf(itemKey, 'layoffs.txt')
    expect(diskName).toMatch(SEALED_DISK_NAME)
    expect(diskName).not.toContain('layoff')
  })

  it('does not open under another file\'s key, another item\'s, or after any byte changed, moved or was cut', async () => {
    const plain = randomBytes(2 * SEALED_CHUNK_BYTES + 3)
    const bytes = await sealed(itemKey, 'x.bin', plain)
    const { fileKey } = await sealedFileOf(itemKey, 'x.bin')
    const fails = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(SealedFileError)
    await fails(unseal((await sealedFileOf(itemKey, 'y.bin')).fileKey, bytes))
    await fails(unseal((await sealedFileOf(randomBytes(32), 'x.bin')).fileKey, bytes))
    for (const at of [10, 30, bytes.length - 1, bytes.length - 20]) {
      const changed = bytes.slice()
      changed[at] ^= 1
      await fails(unseal(fileKey, changed))
    }
    await fails(unseal(fileKey, bytes.slice(0, bytes.length - 1)))
    // The last chunk dropped whole: the one before it is not marked last, so it does not open as last.
    await fails(unseal(fileKey, bytes.slice(0, bytes.length - (3 + 16))))
  })

  it('keeps its path, which only its item\'s key reads', async () => {
    const bytes = await sealed(itemKey, 'images/cover.png', utf8('png'))
    expect(await readSealedPath(itemKey, readerOf(bytes))).toBe('images/cover.png')
    await expect(readSealedPath(randomBytes(32), readerOf(bytes))).rejects.toBeInstanceOf(SealedFileError)
  })

  it('refuses a path that is not one inside an item', async () => {
    await expect(sealedFileOf(itemKey, '../escape')).rejects.toBeInstanceOf(SealedFileError)
  })
})

describe('the key a ticket carries', () => {
  const secret = 's'.repeat(40)
  const binding = { conversation: 'c1', kind: 'artefact' as const, item: 'a1', path: 'index.html', relay: 'relay-1', person: 'p1', version: '1:2' }

  it('opens with the relay secret for exactly what it was sealed for', async () => {
    const key = randomBytes(32)
    const sealedKey = await sealTicketKey(secret, key, binding)
    expect(sealedKey).toMatch(/^[A-Za-z0-9_-]{80}$/)
    expect(Buffer.from(await openTicketKey(secret, sealedKey, binding)).equals(Buffer.from(key))).toBe(true)
  })

  it('opens nothing with another secret or in another ticket', async () => {
    const sealedKey = await sealTicketKey(secret, randomBytes(32), binding)
    await expect(openTicketKey('t'.repeat(40), sealedKey, binding)).rejects.toBeInstanceOf(SealedFileError)
    for (const over of [{ item: 'a2' }, { path: undefined }, { path: 'other.html' }, { person: 'p2' }, { relay: 'relay-2' }, { version: '1:3' }, { conversation: 'c2' }]) {
      await expect(openTicketKey(secret, sealedKey, { ...binding, ...over }), JSON.stringify(over)).rejects.toBeInstanceOf(SealedFileError)
    }
  })
})

describe('naming a conversation file', () => {
  it('takes ids that cannot be read as paths', () => {
    for (const ok of ['c1', '3f0e8a2c-1b4d-4c1e-9a7b-0d1e2f3a4b5c', 'ckx_1']) expect(isConversationStoreId(ok)).toBe(true)
    for (const bad of ['', '.', '..', 'a/b', 'a\\b', '-a', 'a'.repeat(65), 'a b', 'a\0']) expect(isConversationStoreId(bad), bad).toBe(false)
  })

  it('takes paths of plain names only', () => {
    for (const ok of ['index.html', 'images/a b.png', '.hidden']) expect(isConversationItemPath(ok)).toBe(true)
    for (const bad of ['', '/a', 'a/', 'a//b', '..', 'a/../b', './a', 'a\\b', 'a\nb', 'a\0b']) expect(isConversationItemPath(bad), bad).toBe(false)
  })

  it('decodes a browser\'s path once, refusing an encoded slash or step up', () => {
    expect(conversationItemPathFromUrl('images/a%20b.png')).toBe('images/a b.png')
    for (const bad of ['%2e%2e/x', '..%2Fx', 'a%2Fb', '%E0%A4%A', 'a//b', '']) expect(conversationItemPathFromUrl(bad), bad).toBeNull()
  })

  it('reads only the fields its space has', () => {
    expect(readConversationFileRef({ space: 'conversation', conversation: 'c1', kind: 'attachment', item: 'i1', path: 'a.png', site: 's' }))
      .toEqual({ space: 'conversation', conversation: 'c1', kind: 'attachment', item: 'i1', path: 'a.png' })
    expect(readConversationFileRef({ space: 'place', conversation: 'c1', kind: 'attachment', item: 'i1' })).toBeNull()
  })
})
