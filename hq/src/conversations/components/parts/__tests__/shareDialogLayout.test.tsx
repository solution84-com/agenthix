// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import type { ConversationMessageView } from '../../../../shared/conversations/protocol'

// The share dialogs and the shared copy: the dialog bounded to the window, drawn over the whole page, and the words
// drawn as Markdown the way the conversation draws messages (never raw `**bold**`).
const h = vi.hoisted(() => ({ preview: { data: undefined as unknown, error: null as unknown, refetch: vi.fn() } }))
vi.mock('wasp/client/operations', () => ({
  shareConversationMessage: vi.fn(),
  getSharePreview: 'getSharePreview',
  getConversationHeader: 'getConversationHeader',
  useQuery: (q: string) => q === 'getSharePreview' ? h.preview
    : { data: { home: { kind: 'project', projectId: 'p1', name: 'Storefront' } } },
}))

import { ShareDialog } from '../ShareDialog'
import { SharedMessage } from '../SharedMessage'

beforeEach(() => {
  h.preview.data = {
    text: 'Refunds are **up 12%** this week.\n\n- first\n- second', from: { kind: 'project', name: 'Payments' },
    cannotAccess: [], filesLeftOut: 0, previewKey: 'k1',
  }
})
afterEach(cleanup)

describe('Share preview @SC-2283', () => {
  it('is drawn into the page body, with its buttons in a footer outside the scrolling preview', () => {
    const { container } = render(<ShareDialog conversationId="c1" messageId="m1" source={{ who: 'Kernel', at: '10:27' }} onClose={() => {}} />)
    const dialog = screen.getByRole('dialog')
    expect(container.contains(dialog)).toBe(false)
    expect(dialog.closest('.fixed')?.parentElement).toBe(document.body)
    expect(dialog.className).toContain('max-h-full')
    const preview = screen.getByTestId('share-preview')
    const footer = within(dialog).getByTestId('modal-footer')
    expect(preview.contains(footer)).toBe(false)
    for (const name of ['Cancel', 'Edit first', 'Share']) expect(footer.contains(within(dialog).getByRole('button', { name }))).toBe(true)
    expect(preview.parentElement!.className).toContain('overflow-y-auto')
  })

  it('draws the words as Markdown', () => {
    render(<ShareDialog conversationId="c1" messageId="m1" source={{ who: 'Kernel', at: '10:27' }} onClose={() => {}} />)
    const preview = screen.getByTestId('share-preview')
    expect(preview.querySelector('strong')?.textContent).toBe('up 12%')
    expect(preview.querySelectorAll('li')).toHaveLength(2)
    expect(preview.textContent).not.toContain('**')
  })
})

describe('The shared copy in the conversation', () => {
  it('draws the shared words as Markdown', () => {
    const message = {
      id: 'm9', seq: 9, kind: 'TEXT', role: 'PERSON', body: { text: 'Refunds are **up 12%**', sharedFrom: { kind: 'project', name: 'Payments' } },
      createdAt: '2026-11-26T10:00:00.000Z', authorId: 'sam', agentId: null, turnId: null, queueState: 'TAKEN', interrupted: false, operationId: null,
    } as unknown as Extract<ConversationMessageView, { kind: 'TEXT' }>
    render(<SharedMessage message={message} from={{ kind: 'project', name: 'Payments' }} />)
    const copy = screen.getByTestId('shared-message')
    expect(copy.querySelector('strong')?.textContent).toBe('up 12%')
    expect(copy.textContent).not.toContain('**')
  })
})
