// @vitest-environment jsdom
/**
 * Copy to… (attachments spec section 7; the reference's 02 C and D) and the conversation's Photos and files list: no
 * folder until the person picks one, a copy that failed said in the attention dialog with Try again, done saying where
 * and opening it in the place; the list newest first from "Photos and files · n" in the ⋯ menu; Download's failure as
 * the thread's line or the dialog.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { AttachmentView } from '@agenthix/core'

const ops = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  errors: {} as Record<string, unknown>,
  refetch: vi.fn(),
  copyAttachmentTo: vi.fn(),
  getAttachmentLink: vi.fn(),
  open: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  getProjects: 'getProjects', listLocationFiles: 'listLocationFiles',
  getConversationAttachments: 'getConversationAttachments', getConversationPlaces: 'getConversationPlaces', getCopyPlaces: 'getCopyPlaces',
  copyAttachmentTo: ops.copyAttachmentTo, getAttachmentLink: ops.getAttachmentLink,
  useQuery: (op: string, args: { subPath?: string } | undefined, opts?: { enabled?: boolean }) => {
    if (opts?.enabled === false) return { data: undefined, error: null, refetch: ops.refetch, dataUpdatedAt: 0, isLoading: false }
    const key = op === 'listLocationFiles' ? `${op}:${args?.subPath ?? ''}` : op
    return { data: ops.data[key], error: ops.errors[key] ?? null, refetch: ops.refetch, dataUpdatedAt: Date.now(), isLoading: false }
  },
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('../../../storage/pages/viewer/useFileViewer', () => ({ useFileViewer: () => ({ open: ops.open }) }))

import { CopyAttachmentDialog, copiedWords } from '../CopyAttachmentDialog'
import { PhotosAndFilesPanel, addedWords, sentNewestFirst } from '../PhotosAndFiles'
import { AttachmentToolsProvider } from '../AttachmentToolsProvider'
import { AttachmentToolsContext, useAttachmentTools, type AttachmentTools, type CopyPlace } from '../attachmentToolsContext'
import { ConversationMenu } from '../ConversationMenu'
import { ConversationFilesContext, type ConversationFiles } from '../conversationFiles'
import { ThreadNudgesContext } from '../../hooks/useThreadNudges'

const PDF = { id: 'a2', name: 'brand-guide.pdf' }
const storefront = { ownerType: 'project' as const, ownerId: 'p1', name: 'Storefront' }
const view = (over: Partial<AttachmentView>): AttachmentView => ({
  id: 'a1', conversationId: 'c1', name: 'shot.png', kind: 'image', type: 'image/png', size: 2048, addedBy: 'u1',
  addedAt: '2026-11-24T10:52:00.000Z', messageId: 'm1', removed: false, ...over,
})

beforeEach(() => {
  ops.data = { getProjects: [{ id: 'p1', key: 'SF' }], 'listLocationFiles:': { entries: [{ name: 'reports', isDir: true }, { name: 'notes.md', isDir: false }] }, 'listLocationFiles:reports': { entries: [] } }
  ops.errors = {}
  vi.clearAllMocks()
})
afterEach(cleanup)

function copyDialog(places: CopyPlace[] = [storefront]) {
  const onClose = vi.fn()
  render(<CopyAttachmentDialog conversationId="c1" attachment={PDF} places={places} onClose={onClose} />)
  return onClose
}
function pickReports() {
  fireEvent.click(screen.getByRole('button', { name: 'Folder' }))
  fireEvent.click(within(screen.getByRole('list', { name: 'Folders' })).getByRole('button', { name: 'reports' }))
  fireEvent.click(screen.getByRole('button', { name: 'Use this folder' }))
}

describe('Copy to…', () => {
  it('names the file, waits for a folder the person picks, and copies it there', async () => {
    ops.copyAttachmentTo.mockResolvedValue({ name: PDF.name, path: `reports/${PDF.name}` })
    copyDialog()
    expect(screen.getByRole('dialog', { name: `Copy “${PDF.name}” to…` })).toBeTruthy()
    expect(screen.getByText('Choose a folder in Storefront…')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Copy' }) as HTMLButtonElement).disabled).toBe(true)
    pickReports()
    expect(screen.getByText('Storefront › Files › reports')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })) })
    expect(ops.copyAttachmentTo).toHaveBeenCalledWith({ conversationId: 'c1', attachmentId: PDF.id, to: { ownerType: 'project', ownerId: 'p1' }, folder: 'reports' })
    expect(screen.getByRole('status').textContent).toBe('Copied to Storefront › Files › reports.')
  })

  it('says the new name when the one it had was taken, and opens the copy in the place', async () => {
    ops.copyAttachmentTo.mockResolvedValue({ name: 'brand-guide (2).pdf', path: 'reports/brand-guide (2).pdf' })
    const onClose = copyDialog()
    pickReports()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })) })
    expect(screen.getByRole('status').textContent).toBe('Copied to Storefront › Files › reports as brand-guide (2).pdf: the name was taken.')
    fireEvent.click(screen.getByRole('button', { name: 'Open in Storefront' }))
    expect(ops.open).toHaveBeenCalledWith({
      kind: 'file', ref: { space: 'place', loc: { ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: null }, path: 'reports/brand-guide (2).pdf' },
      placePath: '/projects/SF', from: { kind: 'conversation', conversationId: 'c1' },
    })
    expect(onClose).toHaveBeenCalled()
    expect(copiedWords('a.png', 'Your space', '', 'a.png')).toBe('Copied to Your space › Files.')
  })

  it("says a refused copy in the attention dialog in the server's words, with Try again; Close goes back to the choice", async () => {
    ops.copyAttachmentTo.mockRejectedValueOnce(Object.assign(new Error('This came from Payments; copy it there, or share it first.'), { statusCode: 403 }))
    copyDialog()
    pickReports()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })) })
    expect(screen.getByRole('dialog', { name: `“${PDF.name}” was not copied to Storefront` })).toBeTruthy()
    expect(screen.getByTestId('attention-text').textContent).toBe('This came from Payments; copy it there, or share it first.')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByText('Storefront › Files › reports')).toBeTruthy()

    ops.copyAttachmentTo.mockRejectedValueOnce(new Error("The place's Execution Site couldn't write it. Nothing was copied."))
    ops.copyAttachmentTo.mockResolvedValueOnce({ name: PDF.name, path: `reports/${PDF.name}` })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })) })
    expect(ops.copyAttachmentTo).toHaveBeenCalledTimes(3)
    expect(screen.getByRole('status').textContent).toBe('Copied to Storefront › Files › reports.')
  })

  it("says in place when the place's folders can't be read, and nothing can be chosen", () => {
    ops.data['listLocationFiles:'] = undefined
    ops.errors['listLocationFiles:'] = Object.assign(new Error('No such place'), { statusCode: 404 })
    copyDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Folder' }))
    expect(screen.getByText('No such place')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Use this folder' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('offers a choice of place when there are several, and forgets the folder when the place changes', () => {
    copyDialog([storefront, { ownerType: 'user', ownerId: 'u1', name: 'Your space' }])
    pickReports()
    fireEvent.change(screen.getByLabelText('Place'), { target: { value: '1' } })
    expect(screen.getByText('Choose a folder in Your space…')).toBeTruthy()
  })
})

describe('Photos and files', () => {
  const people = [{ id: 'u2', name: 'Mia' }]
  const list = (onOpenAttachment = vi.fn(), tools: AttachmentTools | null = null) => {
    const files: ConversationFiles = { owner: { ownerType: 'project', ownerId: 'p1' }, placePath: '/projects/SF', onOpen: vi.fn(), onOpenTaskFile: vi.fn(), conversationId: 'c1', onOpenAttachment }
    const onClose = vi.fn()
    render(
      <ConversationFilesContext.Provider value={files}>
        <AttachmentToolsContext.Provider value={tools}>
          <PhotosAndFilesPanel conversationId="c1" people={people} me="u1" onClose={onClose} />
        </AttachmentToolsContext.Provider>
      </ConversationFilesContext.Provider>,
    )
    return { onOpenAttachment, onClose }
  }

  it('lists those on sent messages, newest first, each with what it is, who added it and when', () => {
    ops.data.getConversationAttachments = [
      view({ id: 'a1', addedAt: '2026-11-24T10:00:00.000Z' }),
      view({ id: 'a2', name: 'brand-guide.pdf', kind: 'file', type: 'application/pdf', size: 2.1 * 1024 * 1024, addedBy: 'u2', addedAt: '2026-11-24T11:00:00.000Z' }),
      view({ id: 'a3', name: 'unsent.png', messageId: null }),
    ]
    const { onOpenAttachment, onClose } = list()
    const rows = within(screen.getByRole('list', { name: 'Photos and files' })).getAllByRole('listitem')
    expect(rows.map(r => r.querySelector('.font-medium')?.textContent)).toEqual(['brand-guide.pdf', 'shot.png'])
    expect(rows[0]!.textContent).toContain('PDF · 2.1 MB · added by Mia')
    expect(rows[1]!.textContent).toContain('Photo · 2 KB · added by you')
    expect(ops.refetch).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open shot.png' }))
    expect(onOpenAttachment).toHaveBeenCalledWith({ id: 'a1', name: 'shot.png' })
    expect(onClose).toHaveBeenCalled()
    expect(screen.getByText('They go with the conversation.')).toBeTruthy()
  })

  it('says one cleared by the retention setting, which does not open and has no ⋯', () => {
    ops.data.getConversationAttachments = [view({ removed: true })]
    list(vi.fn(), { conversationId: 'c1', places: [storefront], copy: vi.fn(), download: vi.fn() })
    expect(screen.getByText("Removed under the organisation's retention policy")).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Open shot.png' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: /^More for/ })).toBeNull()
    expect(screen.getByText('They go with the conversation. Copy to Storefront… makes a lasting copy in Files.')).toBeTruthy()
  })

  it('says when there are none, and a read that failed in place of the list with Try again', () => {
    ops.data.getConversationAttachments = []
    list()
    expect(screen.getByText('No photos or files yet. Add one with ＋ in the message box.')).toBeTruthy()
    cleanup()
    ops.data.getConversationAttachments = undefined
    ops.errors.getConversationAttachments = new Error('down')
    list()
    expect(screen.getByText('The photos and files could not be read')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(ops.refetch).toHaveBeenCalled()
  })

  it('closes on Escape and on Close', () => {
    ops.data.getConversationAttachments = []
    const { onClose } = list()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('helpers: a former member, and only sent ones', () => {
    expect(addedWords(view({ addedBy: null }), people, 'u1')).toMatch(/^added by a former member · /)
    expect(sentNewestFirst(undefined)).toEqual([])
  })

  it('is an item of the conversation\'s ⋯ menu with its count', () => {
    const onOpen = vi.fn()
    render(<ConversationMenu busy={false} photosAndFiles={{ count: 2, onOpen }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Conversation menu' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Photos and files · 2' }))
    expect(onOpen).toHaveBeenCalled()
  })
})

describe('the tools a conversation gives its photos and files', () => {
  function Probe({ failures }: { failures: 'thread' | 'dialog' }) {
    const tools = useAttachmentTools()
    return <button type="button" onClick={() => tools?.download(PDF, failures)}>{tools ? `places ${tools.places.length}` : 'no tools'}</button>
  }
  const provided = (failures: 'thread' | 'dialog', push = vi.fn()) => {
    render(
      <ThreadNudgesContext.Provider value={{ push, clear: vi.fn() }}>
        <AttachmentToolsProvider conversationId="c1" openedById="u1"><Probe failures={failures} /></AttachmentToolsProvider>
      </ThreadNudgesContext.Provider>,
    )
    return push
  }

  it("offer the places the server says the person may copy into", () => {
    ops.data.getCopyPlaces = { places: [{ ownerType: 'project', ownerId: 'p1', name: 'Storefront' }] }
    provided('thread')
    expect(screen.getByRole('button').textContent).toBe('places 1')
  })

  it('download hands the signed link to the browser', async () => {
    ops.getAttachmentLink.mockResolvedValue({ url: 'https://files.example.com/t/dl', expiresAt: 1 })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    provided('thread')
    await act(async () => { fireEvent.click(screen.getByRole('button')) })
    expect(ops.getAttachmentLink).toHaveBeenCalledWith({ conversationId: 'c1', attachmentId: PDF.id, download: true })
    expect(click).toHaveBeenCalled()
    click.mockRestore()
  })

  it('a failed download is a line in the thread from a message, with Try again', async () => {
    ops.getAttachmentLink.mockRejectedValue(new Error("Can't be reached right now: HQ's relay isn't connected to HQ. Try again in a moment."))
    const push = provided('thread')
    await act(async () => { fireEvent.click(screen.getByRole('button')) })
    expect(push).toHaveBeenCalledWith(expect.objectContaining({
      key: `attachment-download-${PDF.id}`, text: `${PDF.name} was not downloaded: Can't be reached right now: HQ's relay isn't connected to HQ. Try again in a moment.`,
      retry: expect.any(Function),
    }))
  })

  it('and the attention dialog from the list', async () => {
    ops.getAttachmentLink.mockRejectedValue(new Error('That photo or file was not found.'))
    const push = provided('dialog')
    await act(async () => { fireEvent.click(screen.getByRole('button')) })
    expect(push).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: `${PDF.name} was not downloaded` })).toBeTruthy()
    expect(screen.getByTestId('attention-text').textContent).toBe('That photo or file was not found.')
  })
})
