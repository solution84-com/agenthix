/**
 * How a turn's comment areas are read from the store (the unit's comments spec, the part and re-finding it, section 1):
 * only the messages the turn answers, of this conversation, that are people's own text, in the order they were sent.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const findMany = vi.hoisted(() => vi.fn())
vi.mock('wasp/server', () => ({ prisma: { conversationMessage: { findMany } }, HttpError: class extends Error {} }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: { request: vi.fn() } }))
vi.mock('../../files/openFileDeps', () => ({ siteFor: vi.fn() }))
vi.hoisted(() => { process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64') })

import { placeOfLocation } from '@agenthix/core'
import { sealJson } from '../../conversations/sealing'
import { commentAreasOf } from '../areaPictures'

const loc = { ownerType: 'project', ownerId: 'proj-0001' } as const
const copy = (id: string) => ({
  id, on: 'shot.png in Storefront', file: { loc, path: 'files/shot.png' }, sourcePlace: placeOfLocation(loc), by: { id: 'sam', name: 'Sam' },
  says: 'this button', part: { kind: 'area', area: [0.1, 0.1, 0.2, 0.2] }, fingerprint: 'sha256:aa', replies: [], earlier: 0,
})

beforeEach(() => findMany.mockReset())

describe("a turn's comment areas, read from the store @SC-2258", () => {
  it("reads only the turn's own messages of this conversation, people's text alone, oldest first", async () => {
    findMany.mockResolvedValue([])
    await commentAreasOf('conv-1', ['m1', 'm2'], { seesPlaces: async () => true })
    expect(findMany).toHaveBeenCalledTimes(1)
    expect(findMany.mock.calls[0][0]).toEqual({
      where: { id: { in: ['m1', 'm2'] }, conversationId: 'conv-1', role: 'PERSON', kind: 'TEXT' },
      select: { body: true },
      orderBy: { seq: 'asc' },
    })
  })

  it('opens each sealed body it is given, and lists each comment once, in the order the messages were sent', async () => {
    findMany.mockResolvedValue([
      { body: sealJson({ text: 'a', commentCopies: [copy('c1'), copy('c2')] }) },
      { body: sealJson({ text: 'b', commentCopies: [copy('c2'), copy('c3')] }) },
      { body: sealJson({ text: 'no comments here' }) },
    ])
    const areas = await commentAreasOf('conv-1', ['m1', 'm2', 'm3'], { seesPlaces: async () => true })
    expect(areas.map(a => a.commentId)).toEqual(['c1', 'c2', 'c3'])
  })

  it('reads nothing at all when the turn answers no message', async () => {
    expect(await commentAreasOf('conv-1', [], { seesPlaces: async () => true })).toEqual([])
    expect(findMany).not.toHaveBeenCalled()
  })
})
