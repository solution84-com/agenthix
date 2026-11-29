/**
 * Each item's key (adr-0200): 32 random bytes, made with the item's folder and kept in it only wrapped by hq's data
 * key (`SECRETS_MASTER_KEY`, the key message bodies are sealed with), bound to the item it belongs to, so a wrapped
 * key copied into another item's folder does not open. Created with an exclusive create, so two writers into a new
 * item cannot end with two keys.
 */
import { constants } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { ITEM_KEY_FILE, SEALED_KEY_BYTES, itemFolderVersion, randomKeyBytes } from '@agenthix/core/sealed-files'
import { decryptBytesBound, encryptBytesBound } from '../../server/crypto/secretCrypto'
import { ConversationStoreError, itemParts, type ConversationItem } from './folders'

const WRITE_NEW = constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW
const MAX_WRAPPED = 4096

function associatedData(item: ConversationItem): string {
  return `conversation-item-key:v1:${itemParts(item).join(':')}`
}

/** The wrapped key as kept, read without following a link; null when the item has none. */
export async function readWrappedKey(itemDir: string): Promise<Uint8Array | null> {
  let handle: fs.FileHandle
  try {
    handle = await fs.open(path.join(itemDir, ITEM_KEY_FILE), constants.O_RDONLY | constants.O_NOFOLLOW)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw new ConversationStoreError('unreadable', "An item's key could not be read")
  }
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_WRAPPED) throw new ConversationStoreError('unreadable', "An item's key is not a plain file")
    return new Uint8Array(await handle.readFile())
  } finally {
    await handle.close()
  }
}

function unwrap(item: ConversationItem, wrapped: Uint8Array): Uint8Array {
  let key: Buffer
  try {
    key = decryptBytesBound(wrapped, associatedData(item))
  } catch {
    throw new ConversationStoreError('unreadable', "An item's key does not open with hq's data key")
  }
  if (key.length !== SEALED_KEY_BYTES) throw new ConversationStoreError('unreadable', "An item's key is the wrong size")
  return new Uint8Array(key)
}

/** The item's key, unwrapped; null when the item has none yet. */
export async function itemKeyOf(item: ConversationItem, itemDir: string): Promise<Uint8Array | null> {
  const wrapped = await readWrappedKey(itemDir)
  return wrapped ? unwrap(item, wrapped) : null
}

/** Makes of an item's key under way in this process, so two first writes into a new item wait for one key. */
const making = new Map<string, Promise<Uint8Array>>()

/** The item's key, made now when it has none. */
export async function itemKeyMadeIfNew(item: ConversationItem, itemDir: string): Promise<Uint8Array> {
  const pending = making.get(itemDir)
  if (pending) return pending
  const made = makeOrRead(item, itemDir).finally(() => making.delete(itemDir))
  making.set(itemDir, made)
  return made
}

/** Another process writing the key: wait a moment for it to be whole before reading it. */
async function readWhenWhole(item: ConversationItem, itemDir: string): Promise<Uint8Array | null> {
  for (let i = 0; i < 20; i++) {
    const wrapped = await readWrappedKey(itemDir)
    if (wrapped && wrapped.length > 0) {
      try {
        return unwrap(item, wrapped)
      } catch (err) {
        // Half-written is read again; a whole key that does not open is not this item's.
        if (i === 19) throw err
      }
    }
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  return null
}

async function makeOrRead(item: ConversationItem, itemDir: string): Promise<Uint8Array> {
  const key = randomKeyBytes(SEALED_KEY_BYTES)
  let handle: fs.FileHandle
  try {
    handle = await fs.open(path.join(itemDir, ITEM_KEY_FILE), WRITE_NEW, 0o644)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
    const existing = await readWhenWhole(item, itemDir)
    if (!existing) throw new ConversationStoreError('unreadable', "An item's key could not be read")
    return existing
  }
  try {
    await handle.writeFile(encryptBytesBound(key, associatedData(item)))
    await handle.sync()
  } catch (err) {
    await handle.close().catch(() => {})
    await fs.unlink(path.join(itemDir, ITEM_KEY_FILE)).catch(() => {})
    throw err
  }
  await handle.close()
  return key
}

/** A folder ticket's version: the fingerprint of the item's wrapped key (core's `itemFolderVersion`). */
export async function itemVersionOf(itemDir: string): Promise<string | null> {
  const wrapped = await readWrappedKey(itemDir)
  return wrapped ? itemFolderVersion(wrapped) : null
}
