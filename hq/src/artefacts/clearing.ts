/**
 * Clearing artefacts (artefacts spec section 7): an artefact in Recently deleted for 30 days is removed by hq's daily
 * job, its files first and its row last, so a failure part-way leaves a record that still says what remains. Rows
 * are claimed first (`removedAt`), so a person's Restore after the claim restores nothing.
 *
 * The store's sweep asks which content ids have a record (`artefactItemsRecorded`): every content id an artefact row
 * names now. A publish writes its set before the row names it; the sweep's one-day grace covers that window.
 */
import { prisma } from 'wasp/server'
import { artefactOfContentId, type ConversationItemKind } from '@agenthix/core'
import { Logger } from '../server/utils/logger'
import { removeConversationItems, type ConversationItem } from '../storage/conversationStore'
import { RECENTLY_DELETED_MS } from './rows'

const logger = new Logger('Artefacts')

export type ClearingDeps = {
  expired(before: Date): Promise<{ id: string; conversationId: string; contentId: string | null }[]>
  claim(id: string, at: Date): Promise<boolean>
  removeFiles(items: ConversationItem[]): Promise<ConversationItem[]>
  deleteRow(id: string): Promise<void>
}

export const prismaClearingDeps: ClearingDeps = {
  expired: before => prisma.conversationArtefact.findMany({
    where: { deletedAt: { lte: before } }, select: { id: true, conversationId: true, contentId: true }, take: 500,
  }),
  async claim(id, at) {
    const r = await prisma.conversationArtefact.updateMany({ where: { id, deletedAt: { not: null } }, data: { removedAt: at } })
    return r.count === 1
  },
  removeFiles: items => removeConversationItems(items),
  async deleteRow(id) {
    await prisma.conversationArtefact.deleteMany({ where: { id, deletedAt: { not: null } } })
  },
}

/** Removes every artefact whose 30 days in Recently deleted are up; answers how many rows went. */
export async function clearRecentlyDeleted(now: Date = new Date(), deps: ClearingDeps = prismaClearingDeps): Promise<number> {
  const due = await deps.expired(new Date(now.getTime() - RECENTLY_DELETED_MS))
  let cleared = 0
  for (const a of due) {
    if (!(await deps.claim(a.id, now))) continue
    const items: ConversationItem[] = a.contentId ? [{ conversationId: a.conversationId, kind: 'artefact', itemId: a.contentId }] : []
    // Files first; a row whose files are still there stays, claimed, for the next day's run.
    if ((await deps.removeFiles(items)).length > 0) continue
    await deps.deleteRow(a.id)
    cleared += 1
  }
  return cleared
}

/** For the store's sweep: which of a conversation's item folders of a kind have a record. */
export async function artefactItemsRecorded(conversationId: string, kind: ConversationItemKind, ids: string[]): Promise<Set<string>> {
  // Attachments' records are another feature's; until it gives its own answer, none of their folders is swept.
  if (kind !== 'artefact') return new Set(ids)
  const artefactIds = [...new Set(ids.map(artefactOfContentId).filter((v): v is string => v !== null))]
  const rows = artefactIds.length === 0 ? [] : await prisma.conversationArtefact.findMany({
    where: { conversationId, id: { in: artefactIds }, contentId: { not: null } }, select: { contentId: true },
  })
  const named = new Set(rows.map(r => r.contentId as string))
  return new Set(ids.filter(id => named.has(id)))
}

let timer: NodeJS.Timeout | null = null

export function startArtefactClearing(intervalMs = 24 * 60 * 60 * 1000): void {
  if (timer) return
  let running = false
  const run = () => {
    if (running) return
    running = true
    clearRecentlyDeleted()
      .then(n => { if (n > 0) logger.info(`removed ${n} artefact(s) whose 30 days in Recently deleted were up`) })
      .catch(err => logger.warn(`clearing Recently deleted failed: ${err instanceof Error ? err.message : String(err)}`))
      .finally(() => { running = false })
  }
  run()
  timer = setInterval(run, intervalMs)
  timer.unref?.()
}
