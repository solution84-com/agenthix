/**
 * hq's daily sweep of its conversation store (storage spec section 6): every folder in it with no record, more than a
 * day old, is removed. A file is written before its record, so a young folder is left to the next sweep. It covers a
 * removal that failed and every way a conversation's rows go without its folder being named: a delete, a task's,
 * project's or person's removal cascading to its conversations.
 *
 * Today the records are the conversations themselves; the items' records (artefacts, attachments) give `itemsRecorded`
 * when they exist, and until then no item folder is removed for want of one.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { prisma } from 'wasp/server'
import { CONVERSATION_ITEM_FOLDERS, CONVERSATION_ITEM_KINDS, isConversationStoreId, type ConversationItemKind } from '@agenthix/core'
import { Logger } from '../../server/utils/logger'
import { existingStoreRoot } from './folders'
import { removeStoreEntry } from './removal'
import { attachmentsRecorded, clearUnsentAttachments } from '../../conversations/attachments/unsent'
import { holdersRecorded, ownerOfHolder, placeItemsRecorded } from '../../placeArtefacts/holder'

const logger = new Logger('ConversationStore')

export const STORE_SWEEP_GRACE_MS = 24 * 60 * 60 * 1000
const DAY = 24 * 60 * 60 * 1000

export type SweepDeps = {
  /** Which of these folders have a record: a conversation's, or a place's for its own artefacts (placeArtefacts/holder.ts). */
  conversationsRecorded(ids: string[]): Promise<Set<string>>
  /** Which of a conversation's item ids of a kind have a record; absent, item folders are not swept. */
  itemsRecorded?(conversationId: string, kind: ConversationItemKind, ids: string[]): Promise<Set<string>>
}

export type StoreSweepResult = { conversations: number; items: number; strays: number }

export const prismaSweepDeps: SweepDeps = {
  async conversationsRecorded(ids) {
    const [rows, places] = await Promise.all([
      prisma.conversation.findMany({ where: { id: { in: ids } }, select: { id: true } }), holdersRecorded(ids),
    ])
    return new Set([...rows.map(r => r.id), ...places])
  },
  // Attachments have records; any other kind is answered as all recorded until its own records answer for it, so no
  // folder of a kind without records yet is ever swept for want of one.
  async itemsRecorded(conversationId, kind, ids) {
    if (ownerOfHolder(conversationId)) return placeItemsRecorded(conversationId, kind, ids)
    return kind === 'attachment' ? attachmentsRecorded(conversationId, ids) : new Set(ids)
  },
}

async function olderThan(entryPath: string, cutoff: number): Promise<boolean> {
  const stat = await fs.lstat(entryPath).catch(() => null)
  return !!stat && stat.mtimeMs <= cutoff
}

export async function sweepConversationStore(deps: SweepDeps = prismaSweepDeps, now: Date = new Date(), graceMs = STORE_SWEEP_GRACE_MS): Promise<StoreSweepResult> {
  const result: StoreSweepResult = { conversations: 0, items: 0, strays: 0 }
  const root = await existingStoreRoot()
  if (!root) return result
  const cutoff = now.getTime() - graceMs
  const entries = await fs.readdir(root, { withFileTypes: true })

  // Anything hq would not have made here — a file, a link, a name that is no id — goes once it is old enough.
  const ids: string[] = []
  for (const entry of entries) {
    if (entry.isDirectory() && isConversationStoreId(entry.name)) ids.push(entry.name)
    else if (await olderThan(path.join(root, entry.name), cutoff) && (await removeStoreEntry([entry.name]))) result.strays += 1
  }
  if (ids.length === 0) return result

  const recorded = await deps.conversationsRecorded(ids)
  for (const id of ids) {
    if (recorded.has(id)) {
      if (deps.itemsRecorded) result.items += await sweepItems(root, id, deps.itemsRecorded, cutoff)
      continue
    }
    if ((await olderThan(path.join(root, id), cutoff)) && (await removeStoreEntry([id]))) result.conversations += 1
  }
  return result
}

async function sweepItems(root: string, conversationId: string, itemsRecorded: NonNullable<SweepDeps['itemsRecorded']>, cutoff: number): Promise<number> {
  let removed = 0
  for (const kind of CONVERSATION_ITEM_KINDS) {
    const folder = CONVERSATION_ITEM_FOLDERS[kind]
    const dir = path.join(root, conversationId, folder)
    const stat = await fs.lstat(dir).catch(() => null)
    if (!stat?.isDirectory() || stat.isSymbolicLink()) continue
    const items = (await fs.readdir(dir)).filter(isConversationStoreId)
    if (items.length === 0) continue
    const recorded = await itemsRecorded(conversationId, kind, items)
    for (const item of items) {
      if (recorded.has(item) || !(await olderThan(path.join(dir, item), cutoff))) continue
      if (await removeStoreEntry([conversationId, folder, item])) removed += 1
    }
  }
  return removed
}

let timer: NodeJS.Timeout | null = null

/** Sweeps now and then once a day; a failed sweep is logged and tried again the next day, and it never overlaps itself. */
export function startConversationStoreSweep(intervalMs = DAY, deps: SweepDeps = prismaSweepDeps): void {
  if (timer) return
  let running = false
  const run = () => {
    if (running) return
    running = true
    // An unsent upload's record goes first, so this same sweep removes its folder.
    clearUnsentAttachments()
      .then(() => sweepConversationStore(deps))
      .then(r => {
        const n = r.conversations + r.items + r.strays
        if (n > 0) logger.info(`removed ${r.conversations} conversation folder(s), ${r.items} item folder(s) and ${r.strays} other entr(ies) with no record`)
      })
      .catch(err => logger.warn(`conversation store sweep failed: ${err instanceof Error ? err.message : String(err)}`))
      .finally(() => { running = false })
  }
  run()
  timer = setInterval(run, intervalMs)
  timer.unref?.()
}
