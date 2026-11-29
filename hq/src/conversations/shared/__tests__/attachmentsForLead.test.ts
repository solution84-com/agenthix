/**
 * What the model and the agent get of a person's photos and files (attachments spec section 6; security rules 3 and
 * 6): the words name each attachment by id and name; a picture is read by its record, only a sent, live one of the
 * main conversation, and checked again by its bytes in turnPictures.
 */
import { describe, it, expect } from 'vitest'
import { withShared } from '../forLead'
import { attachmentBytes, type AttachmentBytesDeps } from '../turnPicturesFor'

const ID = '20261124T101200456Z-3f2e1d0c'

describe("the turn's words @SC-2264", () => {
  it('names each attachment by id and name, and keeps the picture for the turn to read', () => {
    const body = { attachments: [{ id: ID }], shared: [{ name: 'checkout-bug.png', kind: 'image', mime: 'image/png', size: 3 }] }
    expect(withShared('look', 'm1', body)).toEqual({
      content: `look\n\n[Added to this message: attachment ${ID}: checkout-bug.png, a picture]`,
      shared: [{ messageId: 'm1', name: 'checkout-bug.png', kind: 'image', attachmentId: ID }],
    })
  })

  it("gives no picture for a message naming the place's shared folder", () => {
    const words = withShared('', 'm1', { shared: [{ name: 'old.png', kind: 'image', mime: 'image/png', size: 3 }] })
    expect(words.shared).toBeUndefined()
    expect(words.content).toContain('files/Shared in conversations/old.png')
  })
})

describe("a turn's picture, read by its record", () => {
  const live = { name: 'shot.png', sourcePlace: null, messageId: 'm1', deletedAt: null, removedAt: null }
  const deps = (row: ReturnType<AttachmentBytesDeps['row']> extends Promise<infer R> ? R : never): AttachmentBytesDeps => ({
    row: async () => row,
    read: async (_c, _id, name) => (name === 'shot.png' ? new Uint8Array([1]) : null),
  })

  it('reads a sent, live attachment of the main conversation by its name in the record', async () => {
    expect(await attachmentBytes('c1', ID, deps(live))).toEqual(new Uint8Array([1]))
  })

  it.each([
    ['no attachment id', undefined, live],
    ['no record', ID, null],
    ['unsent', ID, { ...live, messageId: null }],
    ["a place's channel's", ID, { ...live, sourcePlace: 'project:p2' }],
    ['in Recently deleted', ID, { ...live, deletedAt: new Date() }],
    ['removed by retention', ID, { ...live, removedAt: new Date() }],
  ])('reads nothing for %s', async (_why, id, row) => {
    await expect(attachmentBytes('c1', id, deps(row))).rejects.toThrow()
  })
})
