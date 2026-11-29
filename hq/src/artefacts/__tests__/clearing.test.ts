/** Recently deleted (artefacts spec section 7): after 30 days, files first and the row last. */
import { describe, expect, it } from 'vitest'
import type { ConversationItem } from '../../storage/conversationStore'
import { clearRecentlyDeleted, type ClearingDeps } from '../clearing'

const DAY = 24 * 60 * 60 * 1000
const now = new Date('2026-12-31T00:00:00Z')

function deps(rows: { id: string; conversationId: string; contentId: string | null; deletedAt: Date }[], stuck: string[] = []) {
  const log: string[] = []
  const d: ClearingDeps = {
    expired: async before => rows.filter(r => r.deletedAt <= before),
    claim: async id => { log.push(`claim ${id}`); return true },
    removeFiles: async (items: ConversationItem[]) => {
      log.push(`files ${items.map(i => i.itemId).join(',')}`)
      return items.filter(i => stuck.includes(i.itemId))
    },
    deleteRow: async id => { log.push(`row ${id}`) },
  }
  return { d, log }
}

describe("hq's daily job for Recently deleted @SC-2249", () => {
  it('removes an artefact deleted 30 days ago, its files before its row, and leaves a younger one', async () => {
    const { d, log } = deps([
      { id: 'old', conversationId: 'c', contentId: 'old_1', deletedAt: new Date(now.getTime() - 31 * DAY) },
      { id: 'young', conversationId: 'c', contentId: 'young_1', deletedAt: new Date(now.getTime() - 2 * DAY) },
    ])
    expect(await clearRecentlyDeleted(now, d)).toBe(1)
    expect(log).toEqual(['claim old', 'files old_1', 'row old'])
  })

  it('keeps the row while its files are still there, so the record still says what remains', async () => {
    const { d, log } = deps([{ id: 'a', conversationId: 'c', contentId: 'a_1', deletedAt: new Date(now.getTime() - 40 * DAY) }], ['a_1'])
    expect(await clearRecentlyDeleted(now, d)).toBe(0)
    expect(log).toEqual(['claim a', 'files a_1'])
  })
})
