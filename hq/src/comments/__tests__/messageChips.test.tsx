// @vitest-environment jsdom
/**
 * A sent message's comment chips (comments spec section 6, *A comment chip in a sent message*; the reference's 04 B
 * and C): drawn from what hq answers for this reader, a live one opening Comments mode at its comment, one whose
 * comment was removed reading from the message's copy and opening nothing
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { CommentView, MessageCommentChip } from '@agenthix/core'

const h = vi.hoisted(() => ({ chips: [] as unknown[], asked: [] as string[], open: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  getMessageComments: 'getMessageComments',
  useQuery: (op: string, _a: unknown, opts?: { enabled?: boolean }) => {
    if (opts?.enabled === false) return { data: undefined }
    h.asked.push(op)
    return { data: { chips: h.chips } }
  },
}))
vi.mock('../../storage/pages/viewer/useFileViewer', () => ({ useFileViewer: () => ({ open: h.open }) }))

import { MessageCommentChips } from '../components/MessageCommentChips'
import { CommentTrayContext, type CommentTray } from '../commentTray'

const live = (id: string, text: string): MessageCommentChip => ({
  id, state: 'live',
  comment: { id, file: { artefact: '20261124T091502114Z-a1b2c3d4', path: 'index.html' }, part: { kind: 'block', lines: [1, 1], text } } as CommentView,
})

beforeEach(() => { h.asked = []; h.open.mockReset() })
afterEach(cleanup)

describe('comment chips in a sent message @SC-2256', () => {
  it('opens Comments mode at a live chip\'s comment, in the view it was sent from', () => {
    h.chips = [live('c1', 'Starter price')]
    const openComment = vi.fn(() => true)
    const tray: CommentTray = { comments: [], add: vi.fn(), remove: vi.fn(), clear: vi.fn(), openComment }
    render(<CommentTrayContext.Provider value={tray}><MessageCommentChips conversationId="conv" messageId="m1" count={1} /></CommentTrayContext.Provider>)
    fireEvent.click(screen.getByRole('button', { name: 'Starter price' }))
    expect(openComment).toHaveBeenCalledWith('c1', { artefact: '20261124T091502114Z-a1b2c3d4', path: 'index.html' })
    expect(h.open).not.toHaveBeenCalled()
  })

  it('opens the comment\'s file in Comments mode from anywhere else', () => {
    h.chips = [live('c1', 'Starter price')]
    render(<MessageCommentChips conversationId="conv" messageId="m1" count={1} />)
    fireEvent.click(screen.getByRole('button', { name: 'Starter price' }))
    expect(h.open).toHaveBeenCalledWith(expect.objectContaining({ kind: 'artefact', comment: 'c1', file: 'index.html' }))
  })

  it('reads a removed comment from the message\'s copy, "resolved and cleared", opening nothing', () => {
    h.chips = [{ id: 'c2', state: 'cleared', why: 'resolved', copy: { on: 'pricing.md', part: { kind: 'block', lines: [4, 4], text: 'Delivery default' }, says: 'x', by: 'mia' } }]
    render(<MessageCommentChips conversationId="conv" messageId="m1" count={1} />)
    expect(screen.getByTestId('cleared-comment-chip').textContent).toBe('Delivery default · resolved and cleared')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says Unpinned on a live chip whose file hq has learned is gone', () => {
    const gone = live('c3', 'Hero picture')
    if (gone.state === 'live') gone.comment = { ...gone.comment, state: 'open', missingSince: '2026-11-27T10:00:00.000Z' }
    h.chips = [gone, live('c4', 'Still here')]
    render(<MessageCommentChips conversationId="conv" messageId="m1" count={2} />)
    const [first, second] = screen.getAllByTestId('comment-chip')
    expect(first.textContent).toBe('Hero picture · Unpinned')
    expect(second.textContent).toBe('Still here')
  })

  it('asks nothing for a message that carries no comments', () => {
    h.chips = [live('c1', 'Starter price')]
    const { container } = render(<MessageCommentChips conversationId="conv" messageId="m1" count={0} />)
    expect(container.innerHTML).toBe('')
    expect(h.asked).not.toContain('getMessageComments')
  })
})
