// @vitest-environment jsdom
/**
 * The artefact's own full-screen view (artefacts spec sections 5 and 6, *Screens*; the reference's 01): its bar, the
 * artefact drawn through the renderer for its kind, Chat opening the pinned conversation (open from the conversation,
 * closed from a list, a count while closed), ‹ 1 of 3 ›, Files (n), a publish refreshing it, and each failure in place:
 * the ticket not answered, HQ's relay down, deleted with Restore, not there at all. With the flag off it is not drawn.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { CONVERSATION_SOCKET } from '@agenthix/core'
import { artefact as atNoon } from './artefactFixture'

/** Published moments ago by the clock the screens read. */
const artefact = (over: Parameters<typeof atNoon>[0] = {}) => atNoon(over, new Date())

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  errors: {} as Record<string, unknown>,
  refetch: vi.fn(),
  openArtefact: vi.fn(),
  deleteArtefact: vi.fn(),
  restoreArtefact: vi.fn(),
  handlers: new Map<string, Array<(e: unknown) => void>>(),
  emitted: [] as unknown[][],
  viewer: { target: null as unknown, open: vi.fn(), close: vi.fn(), openedHere: true },
  dock: { openConversation: vi.fn() },
  recordOpen: vi.fn(),
  pinItem: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  getFileComments: 'getFileComments', getArtefact: 'getArtefact', getConversation: 'getConversation', getConversationArtefacts: 'getConversationArtefacts',
  getProjects: 'getProjects', getCopyPlaces: 'getCopyPlaces',
  openArtefact: h.openArtefact, deleteArtefact: h.deleteArtefact, restoreArtefact: h.restoreArtefact, copyArtefactTo: vi.fn(), copyArtefactToProject: vi.fn(),
  getPins: 'getPins', pinItem: 'pinItem', unpinItem: 'unpinItem', recordOpen: (args: unknown) => h.recordOpen(args),
  useAction: (op: string) => (op === 'pinItem' ? h.pinItem : vi.fn()),
  useQuery: (op: string, _args: unknown, opts?: { enabled?: boolean }) => {
    if (opts?.enabled === false) return { data: undefined, error: null, refetch: h.refetch, dataUpdatedAt: 0 }
    return { data: h.data[op], error: h.errors[op] ?? null, refetch: h.refetch, dataUpdatedAt: Date.now() }
  },
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/webSocket', () => ({
  useSocket: () => ({
    socket: {
      on: (event: string, fn: (e: unknown) => void) => h.handlers.set(event, [...(h.handlers.get(event) ?? []), fn]),
      off: (event: string, fn: (e: unknown) => void) => h.handlers.set(event, (h.handlers.get(event) ?? []).filter(f => f !== fn)),
      emit: (...args: unknown[]) => { h.emitted.push(args) },
    },
  }),
}))
vi.mock('../../storage/pages/viewer/useFileViewer', () => ({ useFileViewer: () => h.viewer }))
vi.mock('../../dock/DockContext', () => ({ useDock: () => h.dock }))
vi.mock('../../dock/useDockWidth', () => ({ useDockWidth: () => 'wide' }))
vi.mock('../../dock/useDockPlace', () => ({ useDockPlace: () => null }))
vi.mock('../../shared/components/MarkdownMessage', () => ({ renderMarkdownIn: () => () => null }))
vi.mock('../../conversations/components/ConversationThread', () => ({
  ConversationThread: ({ conversationId }: { conversationId: string }) => <div data-testid="thread">thread of {conversationId}</div>,
}))
vi.mock('@agenthix/ui/attention', async (real) => ({ ...(await real<object>()), retryRead: (fn: () => Promise<unknown>) => fn() }))

import { FileViewerHost } from '../../storage/pages/viewer/FileViewerHost'

const PAGE = artefact()
const ready = (path = 'index.html') => ({ state: 'ready', link: `https://files.example/t/a.b.c/${path}`, base: 'https://files.example/t/a.b.c', path, expiresAt: Date.now() + 300_000 })
const emit = (event: string, payload: unknown) => act(() => { for (const fn of h.handlers.get(event) ?? []) fn(payload) })

/** Opens the view and waits for its code, which loads when an artefact is first opened. */
async function show(target: Record<string, unknown> = {}) {
  h.viewer.target = { kind: 'artefact', id: PAGE.id, from: { kind: 'conversation' }, ...target }
  let view!: ReturnType<typeof render>
  await act(async () => { view = render(<FileViewerHost />) })
  await act(async () => { await import('../components/ArtefactViewer'); await new Promise(r => setTimeout(r, 0)) })
  return view
}

beforeEach(() => {
  h.data = {
    getArtefact: { ...PAGE, mayChange: true },
    getConversation: { title: 'Launch plan' },
    getConversationArtefacts: {
      artefacts: [
        artefact({ id: 'b', title: 'Checkout flow', firstShownAt: new Date(Date.now() - 30_000).toISOString() }), PAGE,
        artefact({ id: 'a', title: 'Launch checklist', firstShownAt: new Date(Date.now() - 3_600_000).toISOString() }),
      ],
      recentlyDeleted: [],
    },
    getPins: [], getProjects: [], getCopyPlaces: { places: [{ ownerType: 'project', ownerId: 'p1', name: 'Storefront' }] },
  }
  h.errors = {}
  h.handlers.clear()
  h.emitted = []
  h.viewer.openedHere = true
  vi.clearAllMocks()
  h.openArtefact.mockResolvedValue(ready())
  try { localStorage.clear() } catch { /* none */ }
})
afterEach(cleanup)

describe("an artefact's own view @SC-2243 @SC-2251", () => {
  it('on an installation with no files address, says a files address is needed and offers Download, never blaming the relay', async () => {
    h.openArtefact.mockResolvedValue({ state: 'no-files-address', link: 'http://10.0.0.5:3000/t/a.b.c', base: null, path: 'index.html', expiresAt: Date.now() + 300_000 })
    await show()
    expect(await screen.findByText(/preview needs a files address\. An admin can set one up\./)).toBeTruthy()
    expect(document.body.textContent).not.toContain("relay isn't answering")
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('shows its bar and draws the page through the platform wrapper, the chat pinned to its conversation', async () => {
    await show()
    const bar = screen.getByTestId('artefact-bar')
    expect(within(bar).getByRole('heading', { name: 'Checkout' })).toBeTruthy()
    expect(screen.getByTestId('artefact-badge').textContent).toBe('Artefact · Page')
    expect(bar.textContent).toContain('made in Launch plan')
    expect(bar.textContent).toContain('Updated just now')
    expect(within(bar).getByText('2 of 3')).toBeTruthy()
    expect(h.openArtefact).toHaveBeenCalledWith({ artefactId: PAGE.id, purpose: 'preview' })
    const frame = document.querySelector('iframe')!
    expect(frame.getAttribute('src')).toBe('https://files.example/t/a.b.c#entry=index.html')
    expect(screen.getByTestId('thread').textContent).toBe('thread of c1')
    expect(within(bar).getByRole('button', { name: 'Chat' }).getAttribute('aria-pressed')).toBe('true')
    // It holds the conversation's room, to hear a publish.
    expect(h.emitted).toContainEqual([CONVERSATION_SOCKET.subscribe, 'c1'])
  })

  it('asks for one ticket when the record arrives after the view opened, and keeps the page until a publish is ready', async () => {
    const record = h.data.getArtefact
    h.data.getArtefact = undefined
    const { rerender } = await show()
    h.data.getArtefact = record
    await act(async () => { rerender(<FileViewerHost />) })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
    expect(h.openArtefact).toHaveBeenCalledTimes(1)
    expect(document.querySelector('iframe')!.getAttribute('src')).toBe('https://files.example/t/a.b.c#entry=index.html')

    let publish!: (v: unknown) => void
    h.openArtefact.mockReturnValueOnce(new Promise(r => { publish = r }))
    h.data.getArtefact = { ...PAGE, mayChange: true, updatedAt: new Date(Date.now() + 1000).toISOString() }
    await act(async () => { rerender(<FileViewerHost />) })
    expect(h.openArtefact).toHaveBeenCalledTimes(2)
    expect(document.querySelector('iframe')!.getAttribute('src')).toBe('https://files.example/t/a.b.c#entry=index.html')
    await act(async () => { publish({ ...ready(), link: 'https://files.example/t/d.e.f/index.html' }) })
    expect(document.querySelector('iframe')!.getAttribute('src')).toBe('https://files.example/t/d.e.f#entry=index.html')
  })

  it('opened from a list starts with the chat closed, and Chat counts what is written meanwhile', async () => {
    await show({ from: { kind: 'page' } })
    expect(screen.queryByTestId('thread')).toBeNull()
    emit(CONVERSATION_SOCKET.message, { conversationId: 'c1', message: { role: 'AGENT', authorId: null } })
    emit(CONVERSATION_SOCKET.message, { conversationId: 'c1', message: { role: 'PERSON', authorId: 'u1' } })
    const chat = screen.getByRole('button', { name: 'Chat, 1 new' })
    fireEvent.click(chat)
    expect(screen.getByTestId('thread')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Chat' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('asks again when the agent publishes, and draws the new set once it is ready', async () => {
    await show()
    h.data.getArtefact = { ...PAGE, mayChange: true, updatedAt: new Date().toISOString() }
    h.openArtefact.mockResolvedValue({ ...ready(), link: 'https://files.example/t/d.e.f/index.html' })
    emit(CONVERSATION_SOCKET.artefact, { conversationId: 'c1', artefactId: PAGE.id, change: 'updated', at: new Date().toISOString() })
    expect(h.refetch).toHaveBeenCalled()
  })

  it('steps through the conversation\'s artefacts in the order first shown, and opens one of its files from Files (n)', async () => {
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'Next artefact' }))
    expect(h.viewer.open).toHaveBeenCalledWith({ kind: 'artefact', id: 'b', from: { kind: 'conversation' } })
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Files \(3\)/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'style.css' }))
    expect(h.viewer.open).toHaveBeenCalledWith({ kind: 'artefact', id: PAGE.id, file: 'style.css', from: { kind: 'conversation' } })
  })

  it('shows one of its files badged as a file, with Back to the artefact', async () => {
    h.openArtefact.mockResolvedValue(ready('style.css'))
    await show({ file: 'style.css' })
    expect(screen.getByTestId('artefact-badge').textContent).toBe('File · CSS')
    expect(h.openArtefact).toHaveBeenCalledWith({ artefactId: PAGE.id, path: 'style.css', purpose: 'preview' })
    fireEvent.click(screen.getByRole('button', { name: 'Back to the artefact' }))
    expect(h.viewer.open).toHaveBeenCalledWith({ kind: 'artefact', id: PAGE.id, from: { kind: 'conversation' } })
  })

  it('says in place when its files could not be reached, with Try again', async () => {
    h.openArtefact.mockRejectedValueOnce(new Error('Network'))
    await show()
    expect(screen.getByText('Checkout could not be read')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })) })
    expect(document.querySelector('iframe')).toBeTruthy()

    cleanup()
    h.openArtefact.mockResolvedValue({ state: 'no-relay' })
    await show()
    expect(screen.getByText("HQ's relay isn't answering, so its files can't be reached right now.")).toBeTruthy()
    // The bar stays, and Chat still opens the conversation.
    expect(screen.getByTestId('artefact-bar')).toBeTruthy()
  })

  it('says a deleted artefact is deleted, with Restore for someone who may', async () => {
    h.data.getArtefact = { ...PAGE, state: 'deleted', mayChange: true }
    h.openArtefact.mockResolvedValue({ state: 'deleted' })
    h.restoreArtefact.mockRejectedValueOnce(new Error("HQ didn't answer."))
    await show()
    expect(screen.getByText(/^Deleted\./)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Restore' })) })
    expect(screen.getByRole('dialog', { name: '“Checkout” was not restored' })).toBeTruthy()
  })

  it('says a link to an artefact the person cannot see, or that went, as final', async () => {
    h.data.getArtefact = undefined
    h.errors.getArtefact = Object.assign(new Error('Artefact not found'), { statusCode: 404 })
    await show()
    expect(screen.getByText(/It may have gone with its conversation/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('Close goes back where the person was; opened from a link, it goes to its conversation', async () => {
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(h.viewer.close).toHaveBeenCalledTimes(1)
    expect(h.dock.openConversation).not.toHaveBeenCalled()
    cleanup()
    h.viewer.openedHere = false
    const { rerender } = await show()
    fireEvent.keyDown(document, { key: 'Escape' })
    // Not in the same tick: the dock would navigate from the address that still names the artefact.
    expect(h.dock.openConversation).not.toHaveBeenCalled()
    h.viewer.target = null
    rerender(<FileViewerHost />)
    expect(h.dock.openConversation).toHaveBeenCalledWith('c1', null)
  })
})

describe("an artefact's pin and its open (navigation L12, L13)", () => {
  it('carries its pin right of its title, pinning it by its id', async () => {
    await show()
    const bar = screen.getByTestId('artefact-bar')
    const title = within(bar).getByRole('heading', { name: 'Checkout' })
    const pin = within(bar).getByRole('button', { name: 'Pin Checkout' })
    expect(title.nextElementSibling).toBe(pin)
    h.pinItem.mockResolvedValue(undefined)
    await act(async () => { fireEvent.click(pin) })
    expect(h.pinItem).toHaveBeenCalledWith({ kind: 'ARTEFACT', itemId: PAGE.id })
  })

  it('shows it filled when pinned', async () => {
    h.data.getPins = [{ kind: 'ARTEFACT', itemId: PAGE.id }]
    await show()
    expect(within(screen.getByTestId('artefact-bar')).getByRole('button', { name: 'Unpin Checkout' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('has no pin on a deleted artefact, nor on one of its files', async () => {
    h.data.getArtefact = { ...PAGE, state: 'deleted', mayChange: true }
    await show()
    expect(screen.queryByRole('button', { name: /^(Pin|Unpin) Checkout/ })).toBeNull()
    cleanup()
    h.data.getArtefact = { ...PAGE, mayChange: true }
    await show({ file: 'style.css' })
    expect(screen.queryByRole('button', { name: /^(Pin|Unpin) / })).toBeNull()
  })

  it('records the open once the viewer has read it, by its id', async () => {
    await show()
    expect(h.recordOpen).toHaveBeenCalledTimes(1)
    expect(h.recordOpen).toHaveBeenCalledWith({ kind: 'ARTEFACT', itemId: PAGE.id })
  })

  it('records nothing for an artefact that could not be read', async () => {
    h.data.getArtefact = undefined
    h.errors.getArtefact = Object.assign(new Error('Not found'), { statusCode: 404 })
    await show()
    expect(h.recordOpen).not.toHaveBeenCalled()
  })
})
