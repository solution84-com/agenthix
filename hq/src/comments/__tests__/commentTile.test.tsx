// @vitest-environment jsdom
/**
 * A comment's tile in the list (the board's comment tile, version 4; ui/DESIGN-SYSTEM.md "A card lifts; a row fills"):
 * a card that opens its thread, the chosen one with the ink edge; the words cut to two lines with Show more opening
 * them in place; the one state chip saying why when hovered or pressed; Mention, or Mentioned while it is in the box,
 * and refused with its reason once the box is full.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { CommentView } from '@agenthix/core'
import { CARD_CHOSEN, CARD_CLICKABLE } from '@agenthix/ui/primitives'

vi.mock('../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: () => null }))

import { fileStateWords } from '../commentWords'
import type { CommentMention } from '../components/CommentMention'
import { CommentRow } from '../components/CommentRow'
import type { CommentPeople } from '../hooks/useCommentPeople'
import { placeFile } from './fixtures'

const comment = (over: Partial<CommentView> = {}): CommentView => ({
  id: 'c1', file: placeFile('store'), sourcePlace: 'project:store', by: 'mia', at: '2026-11-25T10:48:00Z',
  part: { kind: 'element', element: 'button', text: 'See what changed' }, fromPage: true, fileFingerprint: null, fileVersion: null, versions: null,
  says: 'Do we need this second button?', state: 'open', resolved: null, missingSince: null, fileState: 'same',
  editedAt: null, toReview: true, mayChange: false, mayPost: true,
  replies: [{ id: 'r1', by: { kind: 'agent', id: 'kernel' }, at: '2026-11-25T10:50:00Z', says: 'Removed it; the page has one button now.', writtenIn: null, movedFrom: null, mayChange: false, editedAt: null }],
  sends: [{ conversation: { id: 'conv', title: 'Launch plan', channelPlace: null }, messageId: 'm1', by: 'mia', at: '2026-11-25T10:49:00Z', asReply: false }],
  ...over,
})

const people: CommentPeople = by => {
  const id = typeof by === 'string' ? by : by?.id ?? null
  return { kind: typeof by === 'object' && by?.kind === 'agent' ? 'agent' : 'person', id, name: id === 'kernel' ? 'Kernel' : 'Mia', avatarUrl: null, me: false }
}

function tile(over: Partial<CommentView> = {}, opts: { selected?: boolean; lost?: boolean; mention?: Partial<CommentMention> } = {}) {
  const onOpen = vi.fn()
  const onMention = vi.fn()
  const mention: CommentMention = { has: () => false, full: false, onMention, ...opts.mention }
  render(<ul><CommentRow comment={comment(over)} n={4} people={people} selected={!!opts.selected} lost={!!opts.lost} phone={false} mention={mention} onOpen={onOpen} /></ul>)
  return { onOpen, onMention, row: within(screen.getByTestId('comment-row')) }
}

afterEach(cleanup)

describe("a comment's tile @SC-2262", () => {
  it('is a card that opens its thread when pressed anywhere, chosen with the ink edge and never the grey fill', () => {
    const { onOpen } = tile({}, { selected: true })
    const li = screen.getByTestId('comment-row')
    expect(li.className).toContain(CARD_CLICKABLE)
    expect(li.className).toContain(CARD_CHOSEN)
    expect(li.className).not.toContain('bg-selected')
    fireEvent.click(screen.getByText('Do we need this second button?'))
    expect(onOpen).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Comment 4, See what changed: open its thread' }))
    expect(onOpen).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Open thread')).toBeTruthy()
  })

  it('shows the latest reply with its author, the count, and nothing of To review, where it was sent, Resolve or ⋯', () => {
    const { row } = tile({ replies: [comment().replies[0], { ...comment().replies[0], id: 'r2', says: 'And the second one.' }] })
    expect(within(screen.getByTestId('latest-reply')).getByText('Kernel')).toBeTruthy()
    expect(row.getByText(/And the second one\./)).toBeTruthy()
    expect(row.queryByText(/Removed it/)).toBeNull()
    expect(row.getByText('2 replies')).toBeTruthy()
    expect(row.queryByText('To review')).toBeNull()
    expect(row.queryByText(/sent to/)).toBeNull()
    expect(row.queryByRole('button', { name: 'Resolve' })).toBeNull()
    expect(row.queryByRole('button', { name: 'More' })).toBeNull()
  })

  it('cuts the words to two lines with Show more, which opens them in place without opening the thread', () => {
    const tall = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(80)
    const box = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(40)
    try {
      const { onOpen, row } = tile()
      expect(screen.getByTestId('comment-says').className).toContain('line-clamp-2')
      fireEvent.click(row.getByRole('button', { name: 'Show more' }))
      expect(screen.getByTestId('comment-says').className).not.toContain('line-clamp-2')
      expect(row.getByRole('button', { name: 'Show less' })).toBeTruthy()
      expect(onOpen).not.toHaveBeenCalled()
    } finally {
      tall.mockRestore()
      box.mockRestore()
    }
  })

  it('offers no Show more when the words fit', () => {
    const { row } = tile()
    expect(row.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('draws the one state chip from the words, saying why on hover and on a press, without opening the thread', () => {
    // Whichever case the words give a chip for (a part that can't be found, or a file that is gone): drawn as it says.
    const over: Partial<CommentView> = fileStateWords(comment(), true) ? {} : { fileState: 'missing' }
    const flag = fileStateWords(comment(over), true)!
    const { onOpen, row } = tile(over, { lost: true })
    const chip = row.getByRole('button', { name: `${flag.tag}: why` })
    expect(chip.textContent).toBe(flag.tag)
    fireEvent.mouseEnter(chip)
    expect(row.getByTestId('comment-state-words').textContent).toContain(flag.why)
    fireEvent.mouseLeave(chip)
    expect(row.queryByTestId('comment-state-words')).toBeNull()
    fireEvent.click(chip)
    expect(row.getByTestId('comment-state-words').textContent).toBe(`${flag.why} It was: “See what changed”.`)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('has no chip while what it points at is there', () => {
    const { row } = tile()
    expect(row.queryByTestId('comment-state-words')).toBeNull()
    expect(row.queryByRole('button', { name: /: why$/ })).toBeNull()
  })

  it('mentions without opening the thread, and says Mentioned while its chip is in the box', () => {
    const { onMention, onOpen, row } = tile()
    fireEvent.click(row.getByRole('button', { name: 'Mention' }))
    expect(onMention).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }))
    expect(onOpen).not.toHaveBeenCalled()
    cleanup()
    const again = tile({}, { mention: { has: id => id === 'c1' } })
    expect(again.row.getByText('Mentioned')).toBeTruthy()
    expect(again.row.queryByRole('button', { name: 'Mention' })).toBeNull()
  })

  it('refuses Mention with its reason once the box holds as many comments as a message carries', () => {
    const { onMention, onOpen, row } = tile({}, { mention: { full: true } })
    const button = row.getByRole('button', { name: 'Mention' })
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    expect(onMention).not.toHaveBeenCalled()
    expect(screen.getByTestId('attention-text').textContent).toMatch(/A message carries at most 30 comments/)
    // Closing the dialog, drawn inside the card, does not open the thread.
    for (const b of screen.getAllByRole('button').filter(b => b.closest('[role="dialog"]'))) fireEvent.click(b)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('offers no Mention to someone who may not post, nor on a resolved comment', () => {
    tile({ mayPost: false })
    expect(screen.queryByRole('button', { name: 'Mention' })).toBeNull()
    cleanup()
    tile({ state: 'resolved', resolved: { by: 'mia', at: '2026-11-25T11:00:00Z' }, mayPost: false })
    expect(screen.queryByRole('button', { name: 'Mention' })).toBeNull()
    expect(screen.getByText(/Resolved by Mia/)).toBeTruthy()
  })
})
