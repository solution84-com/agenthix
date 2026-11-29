// @vitest-environment jsdom
/**
 * A pin's card on the file (comments spec *Screens*, "A pin's card"; the owner's walk, 28 Nov): pressing a pin opens
 * the list's compact card beside it, with Mention and Open thread, which opens the whole thread in the side panel;
 * comments at one spot show one under the other. ✕, Escape, the pin again, a press on the file or an empty part of the
 * list, or the chosen card pressed again let go of the chosen comment. On a phone the compact card is in the sheet.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { CommentView, CommentTarget } from '@agenthix/core'
import { CARD_CHOSEN } from '@agenthix/ui/primitives'

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  errors: {} as Record<string, unknown>,
  asked: [] as string[],
  add: vi.fn(), resolve: vi.fn(), reply: vi.fn(), send: vi.fn(), remove: vi.fn(), edit: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  getFileComments: 'getFileComments', getProjectMembers: 'getProjectMembers',
  getConversation: 'getConversation', getOrgAgents: 'getOrgAgents', getCommentSendWhere: 'getCommentSendWhere',
  addFileComment: h.add, resolveFileComment: h.resolve, replyToFileComment: h.reply, sendConversationMessage: h.send,
  deleteFileComment: h.remove, editFileComment: h.edit,
  useQuery: (op: string, _args: unknown, opts?: { enabled?: boolean }) => {
    if (opts?.enabled === false) return { data: undefined, error: null, refetch: vi.fn(), dataUpdatedAt: 0 }
    h.asked.push(op)
    return { data: h.data[op], error: h.errors[op] ?? null, refetch: vi.fn(async () => {}), dataUpdatedAt: Date.now() }
  },
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'sam' } }) }))
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: { on: vi.fn(), off: vi.fn(), emit: vi.fn() } }) }))
vi.mock('../../shared/hooks/useAgentImageUrl', () => ({ useAgentImageUrl: () => null }))

import { useCommentsView } from '../hooks/useCommentsView'

const FILE: CommentTarget = { loc: { ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: null }, path: 'plans/pricing.md' }
const LP = { id: 'conv-lp', title: 'Launch plan', channelPlace: null }

const view = (id: string, at: string, over: Partial<CommentView> = {}): CommentView => ({
  id, file: FILE, sourcePlace: 'project:p1', by: 'sam', at, part: { kind: 'block', lines: [3, 3], text: '| Starter | One shop | £9 |' },
  fromPage: false, fileFingerprint: null, fileVersion: null, versions: null, says: '£9 feels low', state: 'open', resolved: null,
  missingSince: null, fileState: 'same', editedAt: null, toReview: false, mayChange: false, mayPost: true, replies: [], sends: [], ...over,
})

const starter = view('c1', '2026-11-25T10:48:00Z', {
  sends: [{ conversation: LP, messageId: 'm1', by: 'sam', at: '2026-11-25T10:50:00Z', asReply: false }],
  replies: [{ id: 'r1', by: { kind: 'agent', id: 'kernel' }, at: '2026-11-25T10:53:00Z', says: 'Raised Starter to £12.', writtenIn: LP, movedFrom: null, mayChange: false, editedAt: null }],
  toReview: true,
})
const trial = view('c3', '2026-11-25T10:47:00Z', { by: 'mia', part: { kind: 'block', lines: [9, 9], text: 'Whether Starter keeps the free trial.' }, says: 'Do we keep the free trial?' })
const vat = view('c4', '2026-11-25T10:40:00Z', { state: 'resolved', by: 'ana', says: 'Say that VAT is included', resolved: { by: 'mia', at: '2026-11-25T10:58:00Z' }, mayPost: false })

function comments(over: Partial<{ open: CommentView[]; resolved: CommentView[]; mayPost: boolean; file: unknown }> = {}) {
  const open = over.open ?? [starter, trial]
  return {
    seenBy: { kind: 'place', place: 'project:p1', name: 'Storefront' },
    file: over.file ?? { state: 'ready', fingerprint: `sha256:${'a'.repeat(64)}`, version: '1:1' },
    open, resolved: over.resolved ?? [vat], toReview: open.filter(c => c.toReview).length, mayPost: over.mayPost ?? true,
  }
}

let latest: ReturnType<typeof useCommentsView> | null = null

function Harness({ phone = false }: { phone?: boolean }) {
  const c = useCommentsView({ file: FILE, phone, initialMode: 'comments', initialComment: undefined })
  latest = c
  const frame = c.frameFor('markdown')
  return (
    <div>
      {c.source}
      <div data-testid="on-file">{frame?.card?.node}</div>
      {c.panelFor('markdown')}
    </div>
  )
}

async function shown(phone = false) {
  await act(async () => { render(<Harness phone={phone} />) })
  await act(async () => {})
}
const press = async (ids: string[]) => { await act(async () => { latest!.frameFor('markdown')!.onPinPress(ids) }) }
const card = () => within(screen.getByTestId('on-file'))

beforeEach(() => {
  h.asked = []
  h.errors = {}
  h.data = {
    getFileComments: comments(),
    getProjectMembers: [{ userId: 'mia', person: { name: 'Mia', avatarUrl: null } }, { userId: 'ana', person: { name: 'Ana', avatarUrl: null } }],
    getOrgAgents: { agents: [{ agent: { id: 'kernel', name: 'Kernel', avatarUrl: null } }] },
  }
  for (const f of [h.add, h.resolve, h.reply, h.send, h.remove, h.edit]) f.mockReset().mockResolvedValue({})
})
afterEach(() => { cleanup(); latest = null })

const pinsNow = () => latest!.frameFor('markdown')!.pins.map(p => p.id)
const selectedNow = () => latest!.frameFor('markdown')!.selected

describe("a pin's card: the list's compact card (the owner's walk, 28 Nov) @SC-2262", () => {
  it('opens beside the pin as the compact card, with Mention and Open thread, and no reply box, Resolve or ⋯', async () => {
    await shown()
    expect(latest!.frameFor('markdown')!.card).toBeNull()
    await press(['c1'])
    expect(latest!.frameFor('markdown')!.card!.ids).toEqual(['c1'])
    expect(card().getByTestId('pin-card-comment').getAttribute('data-comment')).toBe('c1')
    expect(card().getByText('£9 feels low')).toBeTruthy()
    expect(within(card().getByTestId('latest-reply')).getByText(/Raised Starter to £12\./)).toBeTruthy()
    expect(card().getByText('1 reply')).toBeTruthy()
    expect(card().queryByTestId('reply-box')).toBeNull()
    expect(card().queryByRole('button', { name: 'Resolve' })).toBeNull()
    expect(card().queryByRole('button', { name: 'More' })).toBeNull()
    // Mention keeps the card open and says Mentioned while its chip is in the box.
    fireEvent.click(card().getByRole('button', { name: 'Mention' }))
    expect(card().getByText('Mentioned')).toBeTruthy()
    expect(latest!.frameFor('markdown')!.card!.ids).toEqual(['c1'])
    // The pin's row is the chosen card in the panel (an ink edge, never the grey fill); the panel keeps its list.
    const row = screen.getAllByTestId('comment-row').find(r => r.getAttribute('data-comment') === 'c1')!
    expect(row.className).toContain(CARD_CHOSEN)
    expect(row.className).not.toContain('bg-selected')
  })

  it('Open thread opens the whole thread in the side panel and closes the card, the comment still chosen', async () => {
    await shown()
    await press(['c1'])
    fireEvent.click(card().getByTestId('open-thread'))
    expect(latest!.frameFor('markdown')!.card).toBeNull()
    expect(selectedNow()).toBe('c1')
    const thread = screen.getByTestId('comment-thread')
    expect(within(thread).getByText('goes to Launch plan')).toBeTruthy()
    expect(within(thread).getByRole('button', { name: 'Resolve' })).toBeTruthy()
  })

  it('shows each comment at one spot as its own compact card, and a press on one opens its thread', async () => {
    await shown()
    await press(['c1', 'c3'])
    expect(card().getByText('2 comments here')).toBeTruthy()
    expect(card().getAllByTestId('pin-card-comment').map(c => c.getAttribute('data-comment'))).toEqual(['c1', 'c3'])
    fireEvent.click(card().getByText('Do we keep the free trial?'))
    expect(latest!.frameFor('markdown')!.card).toBeNull()
    expect(within(screen.getByTestId('comment-thread')).getByText('Do we keep the free trial?')).toBeTruthy()
  })

  it('goes once its comment is no longer open', async () => {
    await shown()
    await press(['c1'])
    h.data.getFileComments = comments({ open: [trial] })
    cleanup()
    await shown()
    await press(['c1'])
    expect(card().queryByTestId('pin-card')).toBeNull()
    expect(latest!.frameFor('markdown')!.card).toBeNull()
  })

  it('is not drawn while ＋ Add is picking a part', async () => {
    await shown()
    await press(['c1'])
    fireEvent.click(screen.getByRole('button', { name: /Add/ }))
    expect(latest!.frameFor('markdown')!.card).toBeNull()
  })

  it('on a phone, a pin puts its compact card in the sheet, with Open thread to the whole of it', async () => {
    await shown(true)
    await press(['c1'])
    expect(latest!.frameFor('markdown')!.card).toBeNull()
    const panel = within(screen.getByTestId('comments-panel'))
    expect(panel.getByTestId('pin-card-comment').getAttribute('data-comment')).toBe('c1')
    expect(panel.queryByTestId('comment-row')).toBeNull()
    fireEvent.click(panel.getByTestId('open-thread'))
    expect(screen.getByTestId('comment-thread')).toBeTruthy()
  })
})

describe('letting go of the chosen comment (the owner, 28 Nov: closing the card left the outline)', () => {
  it('by ✕ on the pin\'s card', async () => {
    await shown()
    await press(['c1'])
    expect(selectedNow()).toBe('c1')
    fireEvent.click(card().getByRole('button', { name: 'Close the card' }))
    expect(latest!.frameFor('markdown')!.card).toBeNull()
    expect(selectedNow()).toBeNull()
  })

  it('by Escape: the card first, then a chosen comment, and only then the panel', async () => {
    await shown()
    await press(['c1'])
    await act(async () => { expect(latest!.escape()).toBe(true) })
    expect(latest!.frameFor('markdown')!.card).toBeNull()
    expect(selectedNow()).toBeNull()
    expect(latest!.mode).toBe('comments')
    // Chosen from the list (its thread, then back), Escape lets go of it before it closes the panel.
    fireEvent.click(screen.getAllByRole('button', { name: /: open its thread$/ })[0])
    fireEvent.click(screen.getByRole('button', { name: 'All comments' }))
    expect(selectedNow()).not.toBeNull()
    await act(async () => { expect(latest!.escape()).toBe(true) })
    expect(selectedNow()).toBeNull()
    expect(latest!.mode).toBe('comments')
    await act(async () => { expect(latest!.escape()).toBe(true) })
    expect(latest!.mode).toBeNull()
  })

  it('by pressing its pin again', async () => {
    await shown()
    await press(['c1'])
    await press(['c1'])
    expect(latest!.frameFor('markdown')!.card).toBeNull()
    expect(selectedNow()).toBeNull()
  })

  it('by a press on the file away from the pins, never while ＋ Add is picking', async () => {
    await shown()
    await press(['c1'])
    await act(async () => { latest!.frameFor('markdown')!.onDeselect!() })
    expect(selectedNow()).toBeNull()
    expect(latest!.frameFor('markdown')!.card).toBeNull()
    await press(['c1'])
    fireEvent.click(screen.getByRole('button', { name: /Add/ }))
    await act(async () => { latest!.frameFor('markdown')!.onDeselect!() })
    expect(selectedNow()).toBe('c1')
  })

  it('by pressing the chosen card again, or an empty part of the list; its name still opens the thread', async () => {
    await shown()
    await press(['c1'])
    const row = () => screen.getAllByTestId('comment-row').find(r => r.getAttribute('data-comment') === 'c1')!
    fireEvent.click(row())
    expect(selectedNow()).toBeNull()
    expect(screen.queryByTestId('comment-thread')).toBeNull()
    // Not chosen, a press on the card opens its thread, as before.
    fireEvent.click(row())
    expect(screen.getByTestId('comment-thread')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'All comments' }))
    expect(selectedNow()).toBe('c1')
    fireEvent.click(screen.getByTestId('comments-list-area'))
    expect(selectedNow()).toBeNull()
    // Chosen, its name (the keyboard's button) still opens the thread rather than letting go.
    await press(['c1'])
    const name = within(row()).getByRole('button', { name: /: open its thread$/ })
    fireEvent.click(name)
    expect(screen.getByTestId('comment-thread')).toBeTruthy()
    expect(selectedNow()).toBe('c1')
  })
})

describe('a comment an agent said it removed the part of', () => {
  it('has no pin, and its card reads Unpinned at once, before the view has looked', async () => {
    h.data.getFileComments = comments({ open: [{ ...starter, removed: true }, trial] })
    await shown()
    expect(pinsNow()).toEqual(['c3'])
    const row = screen.getAllByTestId('comment-row').find(r => r.getAttribute('data-comment') === 'c1')!
    expect(within(row).getByText('Unpinned')).toBeTruthy()
  })
})
