/**
 * Adding a photo or file (attachments spec section 4; security rules 3, 4 and 10): who may, what the bytes are, the
 * name, the limits, and that a failure at any step leaves nothing shown.
 */
import { describe, it, expect, vi } from 'vitest'
import { HttpError } from 'wasp/server'
import { SHARED_FILE_MAX_BYTES, isAttachmentId, isConversationStoreId } from '@agenthix/core'
import { UNSENT_MAX, addAttachmentWith, type AddAttachmentDeps, type NewAttachment } from '../adding'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const AT = new Date('2026-11-24T10:12:00.456Z')

function deps(over: Partial<AddAttachmentDeps> = {}) {
  const written: { item: unknown; name: string }[] = []
  const removed: unknown[] = []
  const recorded: NewAttachment[] = []
  const d: AddAttachmentDeps = {
    requireSpeaker: vi.fn(async () => {}),
    requireChannelReader: vi.fn(async () => {}),
    unsentCount: vi.fn(async () => 0),
    write: vi.fn(async (item, name) => { written.push({ item, name }) }),
    remove: vi.fn(async item => { removed.push(item) }),
    record: vi.fn(async row => {
      recorded.push(row)
      return { ...row, addedBy: row.addedById, addedAt: row.addedAt.toISOString(), messageId: null, removed: false }
    }),
    now: () => AT,
    random: () => '3f2e1d0c',
    ...over,
  }
  return { d, written, removed, recorded }
}

const add = (d: AddAttachmentDeps, over: Partial<{ name: unknown; bytes: Buffer; channel: unknown }> = {}) =>
  addAttachmentWith({ conversationId: 'c1', name: 'checkout-bug.png', bytes: PNG, ...over }, 'u1', d)

describe('adding a photo or file to a message @SC-2263', () => {
  it('writes the file under a folder named by a time-sorted id, then its record with no message', async () => {
    const { d, written, recorded } = deps()
    const view = await add(d)
    expect(view.id).toBe('20261124T101200456Z-3f2e1d0c')
    expect(isAttachmentId(view.id) && isConversationStoreId(view.id)).toBe(true)
    expect(written).toEqual([{ item: { conversationId: 'c1', kind: 'attachment', itemId: view.id }, name: 'checkout-bug.png' }])
    expect(recorded[0]).toMatchObject({
      conversationId: 'c1', sourcePlace: null, name: 'checkout-bug.png', kind: 'image', type: 'image/png', size: PNG.length, addedById: 'u1',
    })
    expect(recorded[0].fingerprint).toMatch(/^[0-9a-f]{64}$/)
  })

  it('refuses someone who may not speak in the conversation before anything is read or written', async () => {
    const { d, written } = deps({ requireSpeaker: async () => { throw new HttpError(404, 'Conversation not found') } })
    await expect(add(d)).rejects.toMatchObject({ statusCode: 404 })
    expect(written).toEqual([])
  })

  it("in a place's channel, needs the person to read that place", async () => {
    const { d, written } = deps({ requireChannelReader: async () => { throw new HttpError(404, 'not found') } })
    await expect(add(d, { channel: 'project:p2' })).rejects.toMatchObject({ statusCode: 404 })
    expect(written).toEqual([])
    const ok = deps()
    await add(ok.d, { channel: 'project:p2' })
    expect(ok.recorded[0].sourcePlace).toBe('project:p2')
  })

  it('reads the kind from the bytes, never the name: a program named .png is refused', async () => {
    const { d, written } = deps()
    const elf = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 1, 2, 0xff])
    await expect(add(d, { name: 'shot.png', bytes: elf })).rejects.toMatchObject({ statusCode: 400 })
    expect(written).toEqual([])
  })

  it('names a file by what its bytes are: text called .png is kept as text', async () => {
    const { d, recorded } = deps()
    await add(d, { name: 'shot.png', bytes: Buffer.from('plain words') })
    expect(recorded[0]).toMatchObject({ kind: 'file', type: 'text/plain', name: 'shot.png.txt' })
  })

  it.each([['../../etc/passwd.png', 'passwd.png'], ['a/b\\c.png', 'c.png'], ['.hidden.png', 'hidden.png'], ['x\u0001y.png', 'x y.png']])(
    'cleans %j to one plain segment', async (raw, clean) => {
      const { d, written } = deps()
      await add(d, { name: raw })
      expect(written[0].name).toBe(clean)
    })

  it('refuses an empty file and one over 10 MB', async () => {
    const { d, written } = deps()
    await expect(add(d, { bytes: Buffer.alloc(0) })).rejects.toMatchObject({ statusCode: 400 })
    const big = Buffer.concat([PNG, Buffer.alloc(SHARED_FILE_MAX_BYTES)])
    await expect(add(d, { bytes: big })).rejects.toMatchObject({ statusCode: 413 })
    expect(written).toEqual([])
  })

  it('bounds the uploads waiting for a message, without locking out a seventh after a failed send', async () => {
    await expect(add(deps({ unsentCount: async () => 6 }).d)).resolves.toMatchObject({ name: 'checkout-bug.png' })
    const { d, written } = deps({ unsentCount: async () => UNSENT_MAX })
    await expect(add(d)).rejects.toMatchObject({ statusCode: 429 })
    expect(written).toEqual([])
  })

  it('refuses one the record step finds over the limit, filled by uploads made together, and removes its file', async () => {
    const { d, removed } = deps({ record: async () => null })
    await expect(add(d)).rejects.toMatchObject({ statusCode: 429 })
    expect(removed).toEqual([{ conversationId: 'c1', kind: 'attachment', itemId: '20261124T101200456Z-3f2e1d0c' }])
  })

  it('writes no record when the file could not be written', async () => {
    const { d, recorded } = deps({ write: async () => { throw new Error('disk full') } })
    await expect(add(d)).rejects.toMatchObject({ statusCode: 500 })
    expect(recorded).toEqual([])
  })

  it('removes the file when its record could not be written', async () => {
    const { d, removed } = deps({ record: async () => { throw new Error('db down') } })
    await expect(add(d)).rejects.toMatchObject({ statusCode: 500 })
    expect(removed).toEqual([{ conversationId: 'c1', kind: 'attachment', itemId: '20261124T101200456Z-3f2e1d0c' }])
  })
})
