/**
 * The keys of a sealed conversation file, all derived by HKDF-SHA-256 (RFC 5869) from one random key per item:
 *
 * - the **item key**: 32 random bytes made when an item's folder is made, kept on disk only wrapped by hq's data key;
 * - a **file key**, one per path inside the item: what a one-file ticket carries, so it opens that file and no other;
 * - the file's **name on disk**, an HMAC of a label under its file key, so no name a person or an agent gave is ever a
 *   path on disk, and the store's folders say nothing of what is in them;
 * - a **content key** per write, from the file key and the random salt in the file's header;
 * - the **names key**, which seals each file's own path inside it, so hq can list an item's files.
 */
import { hkdf, hmac, sha256, toBase64url, toHex, utf8, type Bytes } from '../../host/crypto/webCrypto.js'

export const SEALED_KEY_BYTES = 32

const EMPTY = new Uint8Array(0)
const FILE_KEY_INFO = 'agenthix/conversation-file/file-key/v1\0'
const NAME_LABEL = 'agenthix/conversation-file/disk-name/v1'
const CONTENT_INFO = 'agenthix/conversation-file/content/v1'
const NAMES_INFO = 'agenthix/conversation-file/names/v1'

/** A name on disk is 43 characters of base64url; nothing else in an item's folder has that shape. */
export const SEALED_DISK_NAME = /^[A-Za-z0-9_-]{43}$/

function requireKey(key: Bytes): void {
  if (key.length !== SEALED_KEY_BYTES) throw new Error('A conversation file key is 32 bytes')
}

export async function deriveFileKey(itemKey: Bytes, path: string): Promise<Bytes> {
  requireKey(itemKey)
  return hkdf(itemKey, EMPTY, utf8(FILE_KEY_INFO + path))
}

export async function sealedDiskName(fileKey: Bytes): Promise<string> {
  requireKey(fileKey)
  return toBase64url(await hmac(fileKey, utf8(NAME_LABEL)))
}

export async function deriveContentKey(fileKey: Bytes, salt: Bytes): Promise<Bytes> {
  requireKey(fileKey)
  return hkdf(fileKey, salt, utf8(CONTENT_INFO))
}

export async function deriveNamesKey(itemKey: Bytes): Promise<Bytes> {
  requireKey(itemKey)
  return hkdf(itemKey, EMPTY, utf8(NAMES_INFO))
}

/**
 * Where an item's key is kept in its own folder, wrapped by hq's data key. No file's name on disk can be it: those are
 * all `SEALED_DISK_NAME`s.
 */
export const ITEM_KEY_FILE = 'key'

/** A folder ticket's version: its item key's fingerprint, so a folder made again under the same id is refused. */
export async function itemFolderVersion(wrappedItemKey: Uint8Array): Promise<string> {
  return `key:${toHex(await sha256(wrappedItemKey)).slice(0, 32)}`
}
