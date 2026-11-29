/**
 * hq's conversation store as hq's relay sees it (adr-0200): its own folder, named by `HQ_CONVERSATIONS_ROOT` and
 * mounted read-only, apart from the storage folder uploads are read from. Nothing here reads anything else of hq's
 * storage. A file in it is reached only by ids a verified ticket carries and a name on disk derived from the key in
 * it, never by a path a browser sent.
 */
import { CONVERSATION_ITEM_FOLDERS, isConversationStoreId, type ConversationFileRef } from '@agenthix/core'
import { ITEM_KEY_FILE, SEALED_DISK_NAME } from '@agenthix/core/sealed-files'
import { openWithin, realFolder, type OpenedFile } from '../hqFiles/openWithin'

export type ConversationStore = { readonly root: string }

type Item = Pick<ConversationFileRef, 'conversation' | 'kind' | 'item'>

export function openConversationStore(raw: string | undefined): { ok: true; store: ConversationStore } | { ok: false; problem: string } {
  const given = raw?.trim()
  if (!given) {
    return { ok: false, problem: "HQ_CONVERSATIONS_ROOT is not set: this relay does not serve conversations' files. Mount hq's conversation store read-only and name it there." }
  }
  const root = realFolder(given)
  if (root) return { ok: true, store: { root } }
  return { ok: false, problem: `HQ_CONVERSATIONS_ROOT (${given}) is not a folder this relay can read: it does not serve conversations' files.` }
}

function itemSegments(item: Item): string[] | null {
  if (!isConversationStoreId(item.conversation) || !isConversationStoreId(item.item)) return null
  const kindFolder = CONVERSATION_ITEM_FOLDERS[item.kind]
  return kindFolder ? [item.conversation, kindFolder, item.item] : null
}

/** One sealed file of an item, by its name on disk; null when it is not there or not reachable without a link. */
export async function openItemFile(store: ConversationStore, item: Item, diskName: string): Promise<OpenedFile | null> {
  const segments = itemSegments(item)
  if (!segments || !SEALED_DISK_NAME.test(diskName)) return null
  return openWithin(store.root, [...segments, diskName])
}

/** The item's wrapped key, as kept: only to check a folder ticket's version against. Null when there is none. */
export async function readWrappedItemKey(store: ConversationStore, item: Item): Promise<Uint8Array | null> {
  const segments = itemSegments(item)
  if (!segments) return null
  const opened = await openWithin(store.root, [...segments, ITEM_KEY_FILE])
  if (!opened) return null
  try {
    if (opened.stat.size > 4096) return null
    return new Uint8Array(await opened.handle.readFile())
  } finally {
    await opened.handle.close().catch(() => {})
  }
}
