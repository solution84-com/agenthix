/**
 * hq's daily job for places' artefacts: one in Recently deleted for 30 days goes, files first and row last, as a
 * conversation's does (artefacts/clearing.ts), and so does an upload a day after it was started.
 */
import { prisma } from 'wasp/server'
import { clearRecentlyDeleted, type ClearingDeps } from '../artefacts/clearing'
import { Logger } from '../server/utils/logger'
import { removeConversationItems } from '../storage/conversationStore'
import { holderOf, ownerOfRow } from './holder'

const logger = new Logger('PlaceArtefacts')
const DAY = 24 * 60 * 60 * 1000
export const UPLOAD_KEPT_MS = DAY

export const placeClearingDeps: ClearingDeps = {
  async expired(before) {
    const rows = await prisma.placeArtefact.findMany({
      where: { deletedAt: { lte: before } }, select: { id: true, projectId: true, personId: true, contentId: true }, take: 500,
    })
    return rows.map(r => ({ id: r.id, conversationId: holderOf(ownerOfRow(r)), contentId: r.contentId }))
  },
  async claim(id, at) {
    const r = await prisma.placeArtefact.updateMany({ where: { id, deletedAt: { not: null } }, data: { removedAt: at } })
    return r.count === 1
  },
  removeFiles: items => removeConversationItems(items),
  async deleteRow(id) {
    await prisma.placeArtefact.deleteMany({ where: { id, removedAt: { not: null } } })
  },
}

export async function removeUpload(upload: { id: string; holder: string }): Promise<void> {
  if ((await removeConversationItems([{ conversationId: upload.holder, kind: 'artefact', itemId: upload.id }])).length > 0) return
  await prisma.placeArtefactUpload.deleteMany({ where: { id: upload.id } })
}

export async function clearOldUploads(now: Date = new Date()): Promise<number> {
  const old = await prisma.placeArtefactUpload.findMany({
    where: { createdAt: { lte: new Date(now.getTime() - UPLOAD_KEPT_MS) } }, select: { id: true, holder: true },
  })
  for (const upload of old) await removeUpload(upload)
  return old.length
}

let timer: NodeJS.Timeout | null = null

export function startPlaceArtefactClearing(intervalMs = DAY): void {
  if (timer) return
  const run = () => {
    Promise.all([clearRecentlyDeleted(new Date(), placeClearingDeps), clearOldUploads()])
      .then(([gone, uploads]) => { if (gone + uploads > 0) logger.info(`removed ${gone} artefact(s) deleted 30 days ago and ${uploads} upload(s)`) })
      .catch(err => logger.warn(`clearing places' artefacts failed: ${err instanceof Error ? err.message : String(err)}`))
  }
  run()
  timer = setInterval(run, intervalMs)
  timer.unref?.()
}
