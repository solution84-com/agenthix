/**
 * Where hq's conversation store is (adr-0200, storage spec section 3) and how its folders are reached:
 *
 *   HQ_STORAGE_ROOT/conversations/<conversation id>/{artefacts,attachments}/<item id>/
 *
 * Every folder is built from ids core's `isConversationStoreId` accepts, never from a name a person or an agent gave,
 * and is reached part by part below hq's storage root's real path, each part a plain folder and never a symbolic
 * link. Only hq writes here; no container and no site reaches it, and hq's relay is given it read-only.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { CONVERSATION_ITEM_FOLDERS, isConversationItemKind, isConversationStoreId, type ConversationItemKind } from '@agenthix/core'
import { getHqStorageRoot } from '../../server/hqStoragePaths'

export const CONVERSATION_STORE_FOLDER = 'conversations'

export type ConversationItem = { conversationId: string; kind: ConversationItemKind; itemId: string }

export type ConversationStoreErrorCode = 'invalid' | 'exists' | 'missing' | 'unreadable'

export class ConversationStoreError extends Error {
  constructor(readonly code: ConversationStoreErrorCode, message: string) {
    super(message)
    this.name = 'ConversationStoreError'
  }
}

export function requireConversationId(conversationId: string): void {
  if (!isConversationStoreId(conversationId)) throw new ConversationStoreError('invalid', 'Not a conversation id the store keeps a folder for')
}

/** The folders below the store an item's files are in: by ids alone. */
export function itemParts(item: ConversationItem): string[] {
  requireConversationId(item.conversationId)
  if (!isConversationItemKind(item.kind) || !isConversationStoreId(item.itemId)) {
    throw new ConversationStoreError('invalid', 'Not an item the store keeps a folder for')
  }
  return [item.conversationId, CONVERSATION_ITEM_FOLDERS[item.kind], item.itemId]
}

/** The store's own folder by its real path: hq's storage root's real path and `conversations`, a plain folder. */
async function storeRoot(create: boolean): Promise<string | null> {
  if (create) await fs.mkdir(getHqStorageRoot(), { recursive: true })
  const base = await fs.realpath(getHqStorageRoot()).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT' && !create) return null
    throw err
  })
  if (!base) return null
  const root = path.join(base, CONVERSATION_STORE_FOLDER)
  // Default modes, as hq's uploads have: hq's relay reads the store as another user, and the files are sealed.
  if (create) await fs.mkdir(root).catch((err: NodeJS.ErrnoException) => { if (err.code !== 'EEXIST') throw err })
  const stat = await fs.lstat(root).catch(() => null)
  if (!stat) return null
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new ConversationStoreError('unreadable', "hq's conversation store is not a plain folder")
  return root
}

/** The store's folder, made when it is not there yet. */
export async function conversationStoreRoot(): Promise<string> {
  return (await storeRoot(true)) as string
}

/** The store's folder, or null when nothing was ever written to it. */
export async function existingStoreRoot(): Promise<string | null> {
  return storeRoot(false)
}

/**
 * The folder `parts` names below the store, each part a plain folder reached through no link; made part by part when
 * `create`. Null when it is not there and not to be made.
 */
export async function storeFolder(parts: string[], create: boolean): Promise<string | null> {
  let current = create ? await conversationStoreRoot() : await existingStoreRoot()
  if (!current) return null
  for (const part of parts) {
    current = path.join(current, part)
    if (create) await fs.mkdir(current).catch((err: NodeJS.ErrnoException) => { if (err.code !== 'EEXIST') throw err })
    const stat = await fs.lstat(current).catch(() => null)
    if (!stat) return null
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new ConversationStoreError('unreadable', 'A folder of the conversation store is not a plain folder')
  }
  return current
}
