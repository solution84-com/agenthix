/**
 * What a ticket for a conversation file needs from the store: the key for exactly what it names, and its version. One
 * file gets that file's key, never the item's, so a one-file ticket opens nothing beside it; a folder gets the item's
 * key, its version the fingerprint of the item's wrapped key. The key leaves this module only to be sealed for hq's
 * relay (relays/conversationTickets.ts); it is never logged and never stored.
 */
import { sealedFileOf } from '@agenthix/core/sealed-files'
import { conversationFileFacts } from './files'
import { itemParts, storeFolder, type ConversationItem } from './folders'
import { itemKeyOf, itemVersionOf } from './itemKeys'

export type TicketScope = { key: Uint8Array; version: string }

/** The key and version for one file (`filePath`) or the item's folder; null when it is not in the store. */
export async function ticketScopeOf(item: ConversationItem, filePath?: string): Promise<TicketScope | null> {
  const dir = await storeFolder(itemParts(item), false)
  if (!dir) return null
  const itemKey = await itemKeyOf(item, dir)
  if (!itemKey) return null
  if (filePath === undefined) {
    const version = await itemVersionOf(dir)
    return version ? { key: itemKey, version } : null
  }
  const facts = await conversationFileFacts(item, filePath)
  if (!facts) return null
  return { key: (await sealedFileOf(itemKey, filePath)).fileKey, version: facts.version }
}
