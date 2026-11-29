/**
 * A tool's description is sent to the model on every turn, built with the asker's authority, so one that reads
 * anything is a read like any other (tools/toolReads.ts, `DESCRIPTION_READS`). Every conversation tool says how its
 * description is built, and one declared `static` is run here against a database that refuses every read: a
 * description that starts reading must say how its reads are named.
 */
import { describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ touched: [] as string[] }))
vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: new Proxy({}, {
    get(_t, model) {
      h.touched.push(String(model))
      throw new Error(`a static description read the database: prisma.${String(model)}`)
    },
  }),
}))

import { turnCapability } from '../../../server/controlplane/__tests__/turnFixtures'
import { conversationTools } from '../../work/registry'
import { DESCRIPTION_READS, DESCRIPTION_READ_KINDS } from '../toolReads'

const tools = conversationTools()

describe("every conversation tool's description", () => {
  it.each(tools.map(t => t.name))('%s says how it is built', name => {
    expect(DESCRIPTION_READ_KINDS).toContain(Object.prototype.hasOwnProperty.call(DESCRIPTION_READS, name) ? DESCRIPTION_READS[name] : null)
  })

  it('places no description of a tool that is gone', () => {
    expect(Object.keys(DESCRIPTION_READS).filter(name => !tools.some(t => t.name === name))).toEqual([])
  })

  const fixed = tools.filter(t => DESCRIPTION_READS[t.name] === 'static')

  it('finds the static ones, so an emptied table does not pass silently', () => {
    expect(fixed.map(t => t.name)).toEqual(expect.arrayContaining(['recall', 'search_knowledge', 'ledger', 'expand', 'suggest_place']))
  })

  it.each(fixed.map(t => t.name))('%s, declared static, reads nothing and is the same for every turn', async name => {
    const tool = fixed.find(t => t.name === name)!
    h.touched.length = 0
    const mine = await tool.describe(turnCapability({ conversationId: 'conv-1', actingUserId: 'sam', home: 'PROJECT', projectId: 'storefront' }))
    const theirs = await tool.describe(turnCapability({ conversationId: 'conv-2', actingUserId: 'mia', home: 'PERSON', channelId: 'ch-1' }))
    expect(h.touched).toEqual([])
    expect(theirs).toBe(mine)
  })
})
