/**
 * A file's fingerprint (site protocol 1.3; the unit's comments record file): `sha256:` and the SHA-256 of its content,
 * read from the open descriptor `openSiteFile` gave, so it is the content of exactly the file the version names.
 * Cached by the file's name and version: a file changes its version (size and modified time) when it is written, and a
 * cached fingerprint is never given for another version. A file over `PART_QUOTE_MAX_BYTES` gets none.
 */
import { createHash } from 'node:crypto'
import { PART_QUOTE_MAX_BYTES, fingerprintOfHex, type SiteFileRef } from '@agenthix/core'
import type { FileHandle } from '../../agents/runtime/containedFile'

const CACHE_MAX = 2000
const cache = new Map<string, string>()

const keyOf = (ref: SiteFileRef, version: string) => `${JSON.stringify(ref)}|${version}`

/** The whole file, read from its descriptor, or null when it is larger than the cap. */
export async function readWhole(handle: FileHandle, size: number): Promise<Buffer | null> {
  if (size > PART_QUOTE_MAX_BYTES) return null
  const buf = Buffer.alloc(size)
  let filled = 0
  while (filled < size) {
    const { bytesRead } = await handle.read(buf, filled, size - filled, filled)
    if (bytesRead === 0) break
    filled += bytesRead
  }
  return buf.subarray(0, filled)
}

export function fingerprintOf(bytes: Uint8Array): string {
  return fingerprintOfHex(createHash('sha256').update(bytes).digest('hex'))
}

export async function fileFingerprint(ref: SiteFileRef, version: string, handle: FileHandle, size: number): Promise<string | undefined> {
  const key = keyOf(ref, version)
  const known = cache.get(key)
  if (known) return known
  const bytes = await readWhole(handle, size)
  if (!bytes || bytes.length !== size) return undefined
  const fingerprint = fingerprintOf(bytes)
  cache.set(key, fingerprint)
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!)
  return fingerprint
}
