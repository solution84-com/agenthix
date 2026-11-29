/**
 * Who sees an attachment, and its link (attachments spec section 5; security rules 2, 5 and 7): decided by the record,
 * and one not seen is answered as one that does not exist.
 */
import { describe, it, expect, vi } from 'vitest'
import { HttpError } from 'wasp/server'
import type { ConversationAttachment } from '@prisma/client'
import { ATTACHMENT_NOT_FOUND, RELAY_DOWN, attachmentLinkWith, conversationAttachmentsWith, type LinkDeps } from '../reading'
import { seesAttachment } from '../visibility'

const row = (over: Partial<ConversationAttachment> = {}): ConversationAttachment => ({
  id: '20261124T101200456Z-3f2e1d0c', conversationId: 'c1', sourcePlace: null, name: 'shot.png', kind: 'image',
  type: 'image/png', size: 3, fingerprint: 'f', addedById: 'u1', addedAt: new Date('2026-11-24T10:12:00Z'), messageId: 'm1',
  deletedAt: null, removedAt: null, ...over,
})
const RELAY = { id: 'r1', address: { origin: 'https://relay.example.test', door: 'path' } } as const

function deps(rows: ConversationAttachment[], over: Partial<LinkDeps> = {}) {
  const signed: unknown[] = []
  const d: LinkDeps = {
    requireReader: async () => {},
    rows: async (_c, ids) => rows.filter(r => !ids || ids.includes(r.id)),
    mayReadPlace: async place => place === 'project:readable',
    hqRelay: async () => RELAY as never,
    sign: vi.fn(async (ref, person, download) => { signed.push({ ref, person, download }); return { token: 'aaa.bbb.ccc', expiresAt: 1 } }),
    ...over,
  }
  return { d, signed }
}

describe('who sees an attachment @SC-2265', () => {
  const sees = (r: ConversationAttachment, user = 'u2') => seesAttachment(r, user, { mayReadPlace: async p => p === 'project:readable' })

  it("the main conversation's: any reader of the conversation", async () => {
    expect(await sees(row())).toBe(true)
  })
  it("a place's channel's: only someone who reads that place", async () => {
    expect(await sees(row({ sourcePlace: 'project:readable' }))).toBe(true)
    expect(await sees(row({ sourcePlace: 'project:hidden' }))).toBe(false)
    expect(await sees(row({ sourcePlace: 'not a place' }))).toBe(false)
  })
  it('an unsent one: only its adder', async () => {
    expect(await sees(row({ messageId: null }), 'u1')).toBe(true)
    expect(await sees(row({ messageId: null }), 'u2')).toBe(false)
  })
})

describe('the list a reader sees', () => {
  it("leaves out what is in a channel they cannot read, and others' unsent ones", async () => {
    const rows = [row(), row({ id: 'b', sourcePlace: 'project:hidden' }), row({ id: 'c', messageId: null, addedById: 'u9' })]
    const list = await conversationAttachmentsWith({ conversationId: 'c1' }, 'u2', deps(rows).d)
    expect(list.map(a => a.id)).toEqual([row().id])
  })

  it('refuses someone who does not read the conversation', async () => {
    const { d } = deps([row()], { requireReader: async () => { throw new HttpError(404, 'Conversation not found') } })
    await expect(conversationAttachmentsWith({ conversationId: 'c1' }, 'u2', d)).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('the link that opens one', () => {
  it('is signed for that file, that reader, through hq\'s relay', async () => {
    const { d, signed } = deps([row()])
    const link = await attachmentLinkWith({ conversationId: 'c1', attachmentId: row().id, download: true }, 'u2', d)
    expect(link.url).toMatch(/^https:\/\/relay\.example\.test\/.*aaa\.bbb\.ccc$/)
    expect(signed).toEqual([{
      ref: { space: 'conversation', conversation: 'c1', kind: 'attachment', item: row().id, path: 'shot.png' }, person: 'u2', download: true,
    }])
  })

  it("answers one in a channel the reader cannot read exactly as an unknown id, signing nothing", async () => {
    const hidden = row({ sourcePlace: 'project:hidden' })
    const { d, signed } = deps([hidden])
    const err = (p: Promise<unknown>) => p.then(() => null, (e: HttpError) => ({ status: e.statusCode, message: e.message }))
    const unknown = await err(attachmentLinkWith({ conversationId: 'c1', attachmentId: 'nope' }, 'u2', d))
    expect(unknown).toEqual({ status: 404, message: ATTACHMENT_NOT_FOUND })
    expect(await err(attachmentLinkWith({ conversationId: 'c1', attachmentId: hidden.id }, 'u2', d))).toEqual(unknown)
    expect(signed).toEqual([])
  })

  it('signs nothing for one in Recently deleted or removed by retention', async () => {
    for (const r of [row({ deletedAt: new Date() }), row({ removedAt: new Date() })]) {
      const { d, signed } = deps([r])
      await expect(attachmentLinkWith({ conversationId: 'c1', attachmentId: r.id }, 'u2', d)).rejects.toMatchObject({ statusCode: 404 })
      expect(signed).toEqual([])
    }
  })

  it("says so when hq's relay is not there", async () => {
    const { d } = deps([row()], { hqRelay: async () => null })
    await expect(attachmentLinkWith({ conversationId: 'c1', attachmentId: row().id }, 'u2', d)).rejects.toMatchObject({ statusCode: 503, message: RELAY_DOWN })
  })
})
