// @vitest-environment jsdom
/**
 * A file opened from elsewhere, in the artefacts' full-screen view (artefacts spec section 6, the reference's 01 C):
 * with the flag on, the same layer and bar as an artefact's, with a file's actions; Chat pinned to the conversation the
 * file came from (a chip's, an attachment's, a task's), or *Talk about <file> in…* when there is none; opened once.
 * With the flag off the file viewer is as it was, and nothing is drawn until hq has said which.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { FileOpenAnswer } from '@agenthix/core'

const uiLucideReactPath = vi.hoisted(() => {
  const uiEntry = require.resolve('@agenthix/ui/projects')
  return require('node:module').createRequire(uiEntry).resolve('lucide-react')
})
vi.mock(uiLucideReactPath, async (importOriginal) => {
  const icon = () => null
  return { ...(await importOriginal<object>()), File: icon, FileImage: icon, FileText: icon, Loader2: icon, Folder: icon, ChevronLeft: icon, MoreHorizontal: icon, Download: icon, Maximize2: icon, PanelLeft: icon, X: icon }
})
const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  errors: {} as Record<string, unknown>,
  asked: [] as Array<{ op: string; args: unknown }>,
  openFile: vi.fn(),
  viewer: { target: null as unknown, open: vi.fn(), close: vi.fn(), openedHere: true },
  width: 'wide' as string,
}))
vi.mock('wasp/client/operations', () => ({
  getFeatures: 'getFeatures', getConversation: 'getConversation', getTaskConversation: 'getTaskConversation',
  getConversationAttachments: 'getConversationAttachments', getCopyPlaces: 'getCopyPlaces', getAttachmentLink: vi.fn(),
  getFileFacts: 'getFileFacts', getFileComments: 'getFileComments', getProjectMembers: 'getProjectMembers', getOrgAgents: 'getOrgAgents', getProjects: 'getProjects', getConversationInbox: 'getConversationInbox', getProjectByKey: 'getProjectByKey',
  openFile: h.openFile, openFiles: vi.fn(), openConversationAttachment: vi.fn(),
  useQuery: (op: string, args: unknown, opts?: { enabled?: boolean }) => {
    if (opts?.enabled === false) return { data: undefined, error: null, refetch: vi.fn(), isLoading: false }
    h.asked.push({ op, args })
    return { data: h.data[op], error: h.errors[op] ?? null, refetch: vi.fn(), isLoading: false, dataUpdatedAt: Date.now() }
  },
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/webSocket', () => ({
  useSocket: () => ({ socket: { on: vi.fn(), off: vi.fn(), emit: vi.fn() } }),
  useSocketListener: vi.fn(),
}))
vi.mock('../useFileViewer', () => ({ useFileViewer: () => h.viewer }))
vi.mock('../../../../dock/DockContext', () => ({ useDock: () => null }))
vi.mock('../../../../dock/useDockWidth', () => ({ useDockWidth: () => h.width }))
vi.mock('../../../../artefacts/components/PinnedChat', () => ({
  PinnedChat: ({ conversationId }: { conversationId: string }) => {
    // As the real one: its message box is drawn only once the conversation has been read.
    const [read, setRead] = React.useState(false)
    React.useEffect(() => { const t = setTimeout(() => setRead(true), 50); return () => clearTimeout(t) }, [])
    return <aside data-testid="pinned-chat">chat of {conversationId}{read && <textarea aria-label="Message" />}</aside>
  },
}))
vi.mock('../../../../conversations/components/NewConversationBox', () => ({
  NewConversationBox: ({ initialText, basePath }: { initialText?: string; basePath: string }) => <textarea aria-label="New message" data-base={basePath} defaultValue={initialText} />,
}))
vi.mock('../../../../conversations/components/CopyAttachmentDialog', () => ({
  CopyAttachmentDialog: ({ attachment }: { attachment: { name: string } }) => <div role="dialog" aria-label={`Copy ${attachment.name}`} />,
}))
vi.mock('../../../../shared/components/MarkdownMessage', () => ({ renderMarkdownIn: () => () => null }))
vi.mock('@agenthix/ui/attention', async (real) => ({ ...(await real<object>()), retryRead: (fn: () => Promise<unknown>) => fn() }))

import { FileViewerHost, ShellFileViewer } from '../FileViewerHost'
import { readViewerTarget, viewerTargetOf, withViewer, type ViewerTarget } from '../viewerAddress'

const loc = { ownerType: 'project' as const, ownerId: 'p1', workspaceId: null, taskId: null }
const md = (version = `20:${Date.now() - 2 * 3_600_000}`): FileOpenAnswer => ({
  state: 'ready', facts: { name: 'pricing.md', size: 20, version, contentType: 'text/markdown', kind: 'markdown' },
  previewLink: 'https://files.example.com/t/p', downloadLink: 'https://files.example.com/t/d', expiresAt: Date.now() + 300_000,
})
const chip = (from: ViewerTarget['from']): ViewerTarget => ({
  kind: 'file', ref: { space: 'place', loc, path: 'plans/pricing.md' }, placePath: '/projects/SF', from,
})

/** Opens the host on a target and waits for the view's code, which loads when a file is first opened in it. */
async function show(target: ViewerTarget, how: 'shell' | 'view' = 'view') {
  h.viewer.target = target
  await act(async () => {
    render(<MemoryRouter>{how === 'shell' ? <ShellFileViewer /> : <FileViewerHost />}</MemoryRouter>)
  })
  await act(async () => { await import('../FileView'); await new Promise(r => setTimeout(r, 0)) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
}

beforeEach(() => {
  h.data = {
    getConversation: { id: 'c1', title: 'Launch plan' },
    getProjects: [{ id: 'p1', name: 'Storefront', key: 'SF' }],
    getConversationInbox: {
      conversations: [
        { id: 'old', title: 'Older talk', place: { kind: 'space' }, agent: null, lastMessageAt: new Date(Date.now() - 86_400_000).toISOString(), lastSeq: 1, lastLine: null, needsYou: 0, unread: 0 },
        { id: 'new', title: 'Checkout redesign', place: { kind: 'project', id: 'p1', key: 'SF', name: 'Storefront' }, agent: null, lastMessageAt: new Date().toISOString(), lastSeq: 1, lastLine: null, needsYou: 0, unread: 0 },
      ],
      waiting: 0, needsYou: 0, unread: 0,
    },
    getProjectByKey: { id: 'p1', key: 'SF', name: 'Storefront' },
  }
  h.errors = {}
  h.asked = []
  h.openFile.mockReset().mockResolvedValue(md())
  h.viewer = { target: null, open: vi.fn(), close: vi.fn(), openedHere: true }
  h.width = 'wide'
  localStorage.clear()
})
afterEach(cleanup)

describe('where a file came from, in the address @SC-2296', () => {
  it('carries the conversation and the task Chat opens, and still reads an address written before them', () => {
    const target = chip({ kind: 'conversation', conversationId: 'c1' })
    expect(viewerTargetOf(withViewer('', target))).toEqual(target)
    const task = chip({ kind: 'task', taskKey: 'SF-2', taskId: 't2' })
    expect(viewerTargetOf(withViewer('', task))).toEqual(task)
    expect(readViewerTarget({ ...target, from: { kind: 'conversation' } })?.from).toEqual({ kind: 'conversation' })
  })

  it('drops an id changed by hand to something that is not one', () => {
    expect(readViewerTarget({ ...chip({ kind: 'page' }), from: { kind: 'conversation', conversationId: '../c1' } })?.from).toEqual({ kind: 'conversation' })
    expect(readViewerTarget({ ...chip({ kind: 'page' }), from: { kind: 'task', taskKey: 'SF-2', taskId: 'a b' } })?.from).toEqual({ kind: 'task', taskKey: 'SF-2' })
  })
})

describe('a file in the full-screen view @SC-2296 @SC-2266 @SC-2296', () => {
  it('opens over the whole window with the bar: Close, the name, the badge, where it lives, Download, Chat and ⋯', async () => {
    await show(chip({ kind: 'conversation', conversationId: 'c1' }))
    const layer = screen.getByTestId('file-layer')
    expect(layer.parentElement).toBe(document.body)
    const bar = within(screen.getByTestId('file-bar'))
    expect(bar.getByRole('heading', { name: 'pricing.md' })).toBeTruthy()
    expect(bar.getByTestId('file-badge').textContent).toBe('File · Markdown')
    expect(bar.getByRole('button', { name: 'Storefront › Files › plans' })).toBeTruthy()
    expect(screen.getByTestId('file-bar').textContent).toContain('Storefront › Files › plans · 2 h ago')
    expect(bar.getByRole('link', { name: 'Download' }).getAttribute('href')).toBe('https://files.example.com/t/d')
    fireEvent.click(bar.getByRole('button', { name: 'More' }))
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Copy link', 'Show in Files', expect.stringMatching(/^Mention/)])
    expect(screen.queryByTestId('file-viewer')).toBeNull()
  })

  it('opens the file once, not again for the bar', async () => {
    await show(chip({ kind: 'conversation', conversationId: 'c1' }))
    expect(h.openFile).toHaveBeenCalledTimes(1)
  })

  it('from a conversation, Chat starts open, pinned to it; closed, it stays closed next time', async () => {
    await show(chip({ kind: 'conversation', conversationId: 'c1' }))
    expect(screen.getByTestId('pinned-chat').textContent).toBe('chat of c1')
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }))
    expect(screen.queryByTestId('pinned-chat')).toBeNull()
    cleanup()
    await show(chip({ kind: 'conversation', conversationId: 'c1' }))
    expect(screen.queryByTestId('pinned-chat')).toBeNull()
  })

  it("an attachment's Chat is its conversation", async () => {
    await show({ kind: 'attachment', conversationId: 'c9', id: 'a1', name: 'photo.png', from: { kind: 'conversation', conversationId: 'c9' } })
    expect(screen.getByTestId('pinned-chat').textContent).toBe('chat of c9')
  })

  it("an attachment's bar says who added it and when, and its ⋯ offers Copy to <place>… and Message <agent>…", async () => {
    const addedAt = '2026-11-24T10:52:00.000Z'
    h.data.getConversation = { id: 'c9', title: 'Launch plan', agent: { id: 'k', name: 'Kernel', handle: 'kernel', avatarUrl: null }, people: [{ id: 'u2', name: 'Mia Novak', avatarUrl: null }] }
    h.data.getConversationAttachments = [{ id: 'a1', conversationId: 'c9', name: 'photo.png', kind: 'image', type: 'image/png', size: 10, addedBy: 'u2', addedAt, messageId: 'm1', removed: false }]
    h.data.getCopyPlaces = { places: [{ ownerType: 'project', ownerId: 'p1', name: 'Storefront' }] }
    await show({ kind: 'attachment', conversationId: 'c9', id: 'a1', name: 'photo.png', from: { kind: 'conversation', conversationId: 'c9' } })
    const bar = within(screen.getByTestId('file-bar'))
    expect(screen.getByTestId('file-bar').textContent).toContain('added by Mia Novak')
    // Chat closed, Message Kernel… opens it on the conversation.
    fireEvent.click(bar.getByRole('button', { name: 'Chat' }))
    expect(screen.queryByTestId('pinned-chat')).toBeNull()
    fireEvent.click(bar.getByRole('button', { name: 'More' }))
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual([
      expect.stringContaining('Copy to Storefront…'), expect.stringContaining('Message Kernel…'),
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: /Message Kernel…/ }))
    expect(screen.getByTestId('pinned-chat').textContent).toBe('chat of c9')
    fireEvent.click(bar.getByRole('button', { name: 'More' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Copy to Storefront…/ }))
    expect(screen.getByRole('dialog', { name: 'Copy photo.png' })).toBeTruthy()
  })

  describe('Message <agent>… leaves the keyboard in the message box', () => {
    const attached = async () => {
      h.data.getConversation = { id: 'c9', title: 'Launch plan', agent: { id: 'k', name: 'Kernel', handle: 'kernel', avatarUrl: null }, people: [] }
      await show({ kind: 'attachment', conversationId: 'c9', id: 'a1', name: 'photo.png', from: { kind: 'conversation', conversationId: 'c9' } })
      const press = (el: HTMLElement) => { el.focus(); fireEvent.click(el) }
      return { press, choose: () => { press(screen.getByRole('button', { name: 'More' })); press(screen.getByRole('menuitem', { name: /Message Kernel…/ })) } }
    }

    it('when it opens Chat, whose box comes only once the conversation is read', async () => {
      const { press, choose } = await attached()
      press(screen.getByRole('button', { name: 'Chat' }))
      choose()
      expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull()
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Message' })))
    })

    it('when Chat is open already', async () => {
      const { choose } = await attached()
      const box = await screen.findByRole('textbox', { name: 'Message' })
      choose()
      expect(document.activeElement).toBe(box)
    })

    it('but not when the person has gone on to something else meanwhile', async () => {
      const { press, choose } = await attached()
      press(screen.getByRole('button', { name: 'Chat' }))
      choose()
      fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
      screen.getByRole('button', { name: 'Close' }).focus()
      await screen.findByRole('textbox', { name: 'Message' })
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    })
  })

  it("says the attachment was added by you when it was, and leaves Message out with no agent", async () => {
    h.data.getConversation = { id: 'c9', title: 'Launch plan', agent: null, people: [] }
    h.data.getConversationAttachments = [{ id: 'a1', conversationId: 'c9', name: 'photo.png', kind: 'image', type: 'image/png', size: 10, addedBy: 'u1', addedAt: '2026-11-24T10:52:00.000Z', messageId: 'm1', removed: false }]
    h.data.getCopyPlaces = { places: [] }
    await show({ kind: 'attachment', conversationId: 'c9', id: 'a1', name: 'photo.png', from: { kind: 'conversation', conversationId: 'c9' } })
    expect(screen.getByTestId('file-bar').textContent).toContain('added by you')
    expect(within(screen.getByTestId('file-bar')).queryByRole('button', { name: 'More' })).toBeNull()
  })

  it("a task's file starts with Chat closed, which opens the task's conversation", async () => {
    h.data.getTaskConversation = { conversation: { id: 'tc' }, canStart: true, refusal: null, lead: null }
    await show(chip({ kind: 'task', taskKey: 'SF-2', taskId: 't2' }))
    expect(screen.queryByTestId('pinned-chat')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }))
    expect(screen.getByTestId('pinned-chat').textContent).toBe('chat of tc')
    expect(h.asked).toContainEqual({ op: 'getTaskConversation', args: { taskId: 't2' } })
  })

  it('with no conversation behind it, Chat asks which: recent conversations, newest first, or a new one with the file mentioned', async () => {
    await show(chip({ kind: 'page' }))
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }))
    const picker = within(screen.getByTestId('talk-about-file'))
    expect(picker.getByRole('heading', { name: 'Talk about pricing.md in…' })).toBeTruthy()
    const recent = within(picker.getByRole('list', { name: 'Recent conversations' }))
    expect(recent.getAllByRole('button').map(m => m.textContent)).toEqual([
      expect.stringContaining('Checkout redesign'), expect.stringContaining('Older talk'),
    ])
    // With the picker open, Escape still closes the view.
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(h.viewer.close).toHaveBeenCalledTimes(1)
    fireEvent.click(picker.getByRole('button', { name: 'New conversation' }))
    const box = screen.getByRole('textbox', { name: 'New message' }) as HTMLTextAreaElement
    expect(box.value).toBe('files/plans/pricing.md ')
    expect(box.dataset.base).toBe('/projects/SF')
    fireEvent.click(screen.getByRole('button', { name: 'Back to the conversations' }))
    fireEvent.click(within(screen.getByTestId('talk-about-file')).getByRole('button', { name: /Checkout redesign/ }))
    expect(screen.getByTestId('pinned-chat').textContent).toBe('chat of new')
  })

  it("says in place of the file when it can't be opened, the bar kept, with Try again", async () => {
    h.openFile.mockReset().mockRejectedValue(new Error('HQ did not answer'))
    await show(chip({ kind: 'conversation', conversationId: 'c1' }))
    await act(async () => { await new Promise(r => setTimeout(r, 20)) })
    expect(screen.getByTestId('file-bar')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(within(screen.getByTestId('file-bar')).getByRole('button', { name: 'Download' }).hasAttribute('disabled')).toBe(true)
  })

  it('on a phone: Back at the top left, Chat and ⋯ beside it, Download in ⋯', async () => {
    h.width = 'narrow'
    await show(chip({ kind: 'page' }))
    const bar = within(screen.getByTestId('file-bar'))
    expect(bar.queryByRole('link', { name: 'Download' })).toBeNull()
    fireEvent.click(bar.getByRole('button', { name: 'Back' }))
    expect(h.viewer.close).toHaveBeenCalledTimes(1)
    fireEvent.click(bar.getByRole('button', { name: 'More' }))
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)[0]).toBe('Download')
  })

  it('Close and Escape close it', async () => {
    await show(chip({ kind: 'page' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(h.viewer.close).toHaveBeenCalledTimes(2)
  })
})

describe('Comments mode in the file\'s view (comments spec section 6) @SC-2262', () => {
  it('Comments · n beside Chat opens the comments panel in place of Chat, the two never together', async () => {
    h.data.getFileComments = {
      seenBy: { kind: 'place', place: 'project:p1', name: 'Storefront' }, file: { state: 'ready', fingerprint: null, version: '20:1' },
      open: [], resolved: [], toReview: 0, mayPost: true,
    }
    await show(chip({ kind: 'conversation', conversationId: 'c1' }))
    const bar = within(screen.getByTestId('file-bar'))
    fireEvent.click(bar.getByRole('button', { name: 'Comments · 0' }))
    expect(screen.getByTestId('comments-panel')).toBeTruthy()
    expect(screen.queryByTestId('pinned-chat')).toBeNull()
    expect(screen.getByTestId('comments-seen-by').textContent).toBe('Seen by everyone in Storefront')
    fireEvent.click(bar.getByRole('button', { name: 'Chat' }))
    expect(screen.queryByTestId('comments-panel')).toBeNull()
    expect(screen.getByTestId('pinned-chat')).toBeTruthy()
  })

  it('opens in Comments mode when opened by Comments · n in the Files tool, even from a conversation', async () => {
    h.data.getFileComments = {
      seenBy: { kind: 'place', place: 'project:p1', name: 'Storefront' }, file: { state: 'ready', fingerprint: null, version: '20:1' },
      open: [], resolved: [], toReview: 0, mayPost: true,
    }
    localStorage.clear()
    await show({ ...chip({ kind: 'page' }), panel: 'comments' } as ViewerTarget)
    expect(screen.getByTestId('comments-panel')).toBeTruthy()
    expect(screen.queryByTestId('pinned-chat')).toBeNull()
  })
})

describe("the shell's file view @SC-2296", () => {
  it('is the full-screen view, never a viewer over the main area', async () => {
    await show(chip({ kind: 'conversation', conversationId: 'c1' }), 'shell')
    expect(screen.getByTestId('file-layer')).toBeTruthy()
    expect(screen.queryByTestId('file-viewer')).toBeNull()
  })
})
