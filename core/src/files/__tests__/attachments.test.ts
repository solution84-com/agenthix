import { describe, it, expect } from 'vitest'
import {
  attachmentIdAt, attachmentRefsOf, isAttachmentId, numberedFileName, placeFileNameProblem,
} from '../attachments.js'
import { isConversationStoreId } from '../conversationFiles.js'

describe("a conversation's attachments @SC-2263", () => {
  it('mints an id from the time and a random part, sorting by time, that the store keeps a folder for', () => {
    const id = attachmentIdAt(new Date('2026-11-24T10:12:00.456Z'), '3f2e1d0c')
    expect(id).toBe('20261124T101200456Z-3f2e1d0c')
    expect(isAttachmentId(id) && isConversationStoreId(id)).toBe(true)
    expect(attachmentIdAt(new Date('2026-11-24T10:12:00.457Z'), '00000000') > id).toBe(true)
    expect(() => attachmentIdAt(new Date(), 'nothex!!')).toThrow()
  })

  it('reads a message body\'s ids, leaving out anything that is not one, and each once', () => {
    const a = '20261124T101200456Z-3f2e1d0c'
    expect(attachmentRefsOf([{ id: a }, { id: a }, { id: '../x' }, 'x', null])).toEqual([{ id: a }])
    expect(attachmentRefsOf('nope')).toEqual([])
  })

  it('takes a file name of one plain segment for an upload, refusing, never rewriting, anything else', () => {
    expect(placeFileNameProblem('notes v2.bin')).toBeNull()
    for (const bad of ['', '.', '..', 'a/b', 'a\\b', 'a\u0000b', 'x'.repeat(256), 'é']) expect(placeFileNameProblem(bad), bad).not.toBeNull()
  })

  it('numbers a taken name before its extension, or at its end', () => {
    expect(numberedFileName('shot.png', 2)).toBe('shot (2).png')
    expect(numberedFileName('notes', 3)).toBe('notes (3)')
    expect(numberedFileName('.env', 2)).toBe('.env (2)')
  })
})
