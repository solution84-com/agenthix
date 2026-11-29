// @vitest-environment jsdom
/**
 * A message's photos and files (attachments spec, *Screens › A message with photos and files*; the reference's 06 B):
 * photos as thumbnails, any other file as a card with its kind and size, each opening in the file viewer; in a
 * conversation, ⋯ with Open, Copy to <place>…, Download and "Deleted with the conversation". A thumbnail HQ's
 * relay can't serve says so with Try again; a failed Download is a line in the thread.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ReadNudgesHeld } from '@agenthix/ui/attention'

const ops = vi.hoisted(() => ({ openConversationAttachment: vi.fn(), getAttachmentLink: vi.fn() }))
vi.mock('wasp/client/operations', () => ops)

import { SharedInMessage, Thumbnail, CANT_BE_REACHED, NOT_THERE, inMessageOf, type InMessage } from '../SharedInMessage'
import { ConversationFilesContext, type ConversationFiles } from '../conversationFiles'
import { AttachmentToolsContext, type AttachmentTools } from '../attachmentToolsContext'
import { AttachmentMenu, copyLabel } from '../AttachmentMenu'

const PHOTO: InMessage = { id: '20261124T101200456Z-3f2e1d0c', name: 'checkout-bug.png', kind: 'image', type: 'image/png', size: 9 }
const PDF: InMessage = { id: '20261124T101200457Z-4a5b6c7d', name: 'brand-guide.pdf', kind: 'file', type: 'application/pdf', size: 2.1 * 1024 * 1024 }
const body = { attachments: [{ id: PHOTO.id }, { id: PDF.id }], shared: [{ name: PHOTO.name, kind: 'image', mime: 'image/png', size: 9 }, { name: PDF.name, kind: 'file', mime: 'application/pdf', size: PDF.size }] }
const ready = { state: 'ready', previewLink: 'https://files.example.com/t/preview', downloadLink: 'https://files.example.com/t/download', facts: {}, expiresAt: 1 }
const storefront = { ownerType: 'project' as const, ownerId: 'p1', name: 'Storefront' }

function tools(over: Partial<AttachmentTools> = {}): AttachmentTools {
  return { conversationId: 'c1', places: [storefront], copy: vi.fn(), download: vi.fn(), ...over }
}
const files = (onOpenAttachment = vi.fn()): ConversationFiles => ({
  owner: { ownerType: 'project', ownerId: 'p1' }, placePath: '/projects/SF', onOpen: vi.fn(), onOpenTaskFile: vi.fn(), conversationId: 'c1', onOpenAttachment,
})
function inThread(t: AttachmentTools | null, onOpen = vi.fn()) {
  render(
    <ConversationFilesContext.Provider value={files(onOpen)}>
      <AttachmentToolsContext.Provider value={t}><SharedInMessage body={body} /></AttachmentToolsContext.Provider>
    </ConversationFilesContext.Provider>,
  )
  return onOpen
}

beforeEach(() => { ops.openConversationAttachment.mockReset(); ops.getAttachmentLink.mockReset() })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('the photos and files under a message @SC-2264', () => {
  it('reads each from the body by id, in order, with what it recorded of it', () => {
    expect(inMessageOf(body)).toEqual([PHOTO, PDF])
    expect(inMessageOf({ attachments: [{ id: PHOTO.id }], shared: [] })).toEqual([])
  })

  it("draws the thumbnail when mounted twice, as React's development mode mounts it", async () => {
    ops.openConversationAttachment.mockResolvedValue(ready)
    render(<React.StrictMode><Thumbnail conversationId="c1" attachment={PHOTO} tools={null} /></React.StrictMode>)
    expect(await screen.findByRole('img', { name: PHOTO.name })).toBeTruthy()
  })

  it('draws a photo as its thumbnail and a PDF as a card with its kind and size, each opening in the viewer', async () => {
    ops.openConversationAttachment.mockResolvedValue(ready)
    const onOpen = inThread(null)
    expect(await screen.findByRole('img', { name: PHOTO.name })).toBeTruthy()
    expect(screen.getByText('PDF · 2.1 MB')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: `Open ${PDF.name}` }))
    expect(onOpen).toHaveBeenCalledWith({ id: PDF.id, name: PDF.name })
    fireEvent.click(screen.getByRole('button', { name: `Open ${PHOTO.name}` }))
    expect(onOpen).toHaveBeenLastCalledWith({ id: PHOTO.id, name: PHOTO.name })
  })

  it('has ⋯ on each where the conversation gives its tools, and none without them', async () => {
    ops.openConversationAttachment.mockResolvedValue(ready)
    inThread(null)
    await screen.findByRole('img', { name: PHOTO.name })
    expect(screen.queryByRole('button', { name: /^More for/ })).toBeNull()
    cleanup()
    inThread(tools())
    await screen.findByRole('img', { name: PHOTO.name })
    expect(screen.getAllByRole('button', { name: /^More for/ })).toHaveLength(2)
  })

  it('names the files, and nothing else, outside a conversation', () => {
    render(<SharedInMessage body={body} />)
    expect(screen.getByTestId('shared-in-message').textContent).toBe(`${PHOTO.name}${PDF.name}`)
    expect(ops.openConversationAttachment).not.toHaveBeenCalled()
  })
})

describe("a photo's thumbnail", () => {
  const thumb = () => render(<Thumbnail conversationId="c1" attachment={PHOTO} tools={null} onOpen={vi.fn()} />)

  it("says HQ's relay can't serve it right now, at once, with Try again that loads it", async () => {
    ops.openConversationAttachment.mockResolvedValueOnce({ state: 'relay-unavailable', siteName: 'HQ', relayName: 'hq relay' }).mockResolvedValueOnce(ready)
    thumb()
    expect((await screen.findByTestId('attachment-unreachable')).textContent).toContain(CANT_BE_REACHED)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })) })
    expect(screen.getByRole('img', { name: PHOTO.name })).toBeTruthy()
  })

  it('says one not there any more, with no Try again', async () => {
    ops.openConversationAttachment.mockResolvedValue({ state: 'not-found' })
    thumb()
    expect((await screen.findByTestId('attachment-unreachable')).textContent).toContain(NOT_THERE)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('tries a failed read again quietly, and says so only after the retries', async () => {
    vi.useFakeTimers()
    ops.openConversationAttachment.mockRejectedValue(new Error('down'))
    thumb()
    await act(async () => { await vi.advanceTimersByTimeAsync(1500) })
    expect(screen.queryByTestId('attachment-unreachable')).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(ops.openConversationAttachment).toHaveBeenCalledTimes(4)
    expect(screen.getByTestId('attachment-unreachable').textContent).toContain(CANT_BE_REACHED)
  })

  it('holds the words back while the frame says HQ is not answering', async () => {
    vi.useFakeTimers()
    ops.openConversationAttachment.mockRejectedValue(new Error('down'))
    render(<ReadNudgesHeld.Provider value><Thumbnail conversationId="c1" attachment={PHOTO} tools={null} /></ReadNudgesHeld.Provider>)
    await act(async () => { await vi.advanceTimersByTimeAsync(12_000) })
    expect(screen.getByTestId('attachment-unreachable').textContent).toBe(PHOTO.name)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('says it can not be reached when the link it was given does not load', async () => {
    ops.openConversationAttachment.mockResolvedValue(ready)
    thumb()
    fireEvent.error(await screen.findByRole('img', { name: PHOTO.name }))
    expect(screen.getByTestId('attachment-unreachable').textContent).toContain(CANT_BE_REACHED)
  })
})

describe("a photo or file's ⋯", () => {
  const menu = (t: AttachmentTools, onOpen = vi.fn()) => {
    render(<AttachmentMenu attachment={PDF} tools={t} onOpen={onOpen} failures="thread" />)
    fireEvent.click(screen.getByRole('button', { name: `More for ${PDF.name}` }))
    return onOpen
  }

  it('offers Open, Copy to its place…, Download, and says it is deleted with the conversation', () => {
    const t = tools()
    const onOpen = menu(t)
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Open', 'Copy to Storefront…Copies it into Storefront’s Files', 'Download'])
    expect(screen.getByText('Deleted with the conversation')).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: /Copy to Storefront/ }))
    expect(t.copy).toHaveBeenCalledWith(PDF)
    expect(screen.queryByRole('menu')).toBeNull()
    cleanup()
    menu(t, onOpen)
    fireEvent.click(screen.getAllByRole('menuitem', { name: 'Open' })[0]!)
    expect(onOpen).toHaveBeenCalled()
  })

  it('has no Copy to… without a place the person may work in, and says "Copy to…" with several', () => {
    menu(tools({ places: [] }))
    expect(screen.queryByRole('menuitem', { name: /Copy to/ })).toBeNull()
    expect(copyLabel([storefront, { ownerType: 'user', ownerId: 'u1', name: 'Your space' }])).toEqual({ label: 'Copy to…', hint: "Copies it into a place's Files" })
  })

  it('downloads through the tools, saying where a failure goes', () => {
    const t = tools()
    menu(t)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Download' }))
    expect(t.download).toHaveBeenCalledWith(PDF, 'thread')
  })
})
