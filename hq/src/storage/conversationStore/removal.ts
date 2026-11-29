/**
 * Removing from hq's conversation store (storage spec section 6): hq's alone, no site involved. The caller removes
 * the rows first, so a file waiting to be removed is never served; then the folder goes, retried until it is gone.
 * What a retry still misses, hq's daily sweep removes (sweep.ts), as a folder with no record.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { Logger } from '../../server/utils/logger'
import { isConversationStoreId } from '@agenthix/core'
import { existingStoreRoot, itemParts, type ConversationItem } from './folders'

const logger = new Logger('ConversationStore')

/** Waits between tries after the first fails; past the last, the daily sweep takes it. */
export const REMOVAL_RETRY_DELAYS_MS = [1_000, 10_000, 60_000, 10 * 60_000, 60 * 60_000] as const

/**
 * Removes one entry below the store's root by its parts, which must each be a plain folder reached through no link
 * (the last may be anything: a link is removed itself, never followed). Resolves true when it is gone, whether it was
 * there or not.
 */
export async function removeStoreEntry(parts: string[]): Promise<boolean> {
  const root = await existingStoreRoot()
  if (!root) return true
  let current = root
  for (const [i, part] of parts.entries()) {
    current = path.join(current, part)
    const stat = await fs.lstat(current).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return null
      throw err
    })
    if (!stat) return true
    // A link above the last part would lead out of the store: hq never makes one, and nothing past it is touched.
    if (i < parts.length - 1 && (stat.isSymbolicLink() || !stat.isDirectory())) return false
  }
  // Recursive removal removes a link it meets, never what it points at.
  await fs.rm(current, { recursive: true, force: true })
  return true
}

type Remove = () => Promise<boolean>

/** Tries now; on failure, again after each delay, without holding up the caller. Resolves with the first try's outcome. */
export async function removeUntilGone(what: string, remove: Remove, delays: readonly number[] = REMOVAL_RETRY_DELAYS_MS): Promise<boolean> {
  const attempt = async () => remove().catch((err: unknown) => {
    logger.warn(`could not remove ${what}: ${err instanceof Error ? err.message : String(err)}`)
    return false
  })
  if (await attempt()) return true
  let i = 0
  const again = () => {
    if (i >= delays.length) {
      logger.warn(`${what} is still there; hq's daily sweep will remove it`)
      return
    }
    const timer = setTimeout(() => { void attempt().then(gone => { if (!gone) again() }) }, delays[i++])
    timer.unref?.()
  }
  again()
  return false
}

/**
 * Removes a conversation's whole folder from the store, after its rows are gone. Never throws: a removal that fails is
 * retried, then left to the daily sweep.
 */
export async function removeConversationFiles(conversationId: string, delays?: readonly number[]): Promise<boolean> {
  // An id the store could never have made a folder for has none to remove.
  if (!isConversationStoreId(conversationId)) return true
  return removeUntilGone(`conversation ${conversationId}'s files`, () => removeStoreEntry([conversationId]), delays)
}

/**
 * Removes the given items' folders, after their records are gone or marked removed: for deleting a place, erasing a
 * person's own space, retention and Recently deleted. Resolves with the items still there after the first try, which
 * are retried as a conversation's folder is.
 */
export async function removeConversationItems(items: ConversationItem[], delays?: readonly number[]): Promise<ConversationItem[]> {
  const left: ConversationItem[] = []
  for (const item of items) {
    const parts = itemParts(item)
    if (!(await removeUntilGone(`${item.kind} ${item.itemId}'s files`, () => removeStoreEntry(parts), delays))) left.push(item)
  }
  return left
}
