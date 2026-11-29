// @vitest-environment jsdom
/**
 * The box floating over the thread growing (a "Not sent" line above it, a longer message being written) never covers
 * the thread's last lines: the view moves up by as much as the box grew (design review 1, finding 11).
 */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'

vi.mock('wasp/client/operations', () => ({ useQuery: () => ({ data: undefined }), getUserSettings: 'getUserSettings' }))
vi.mock('../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))

import { ThreadMessages } from '../ThreadMessages'

afterEach(cleanup)

const agent = { id: 'a1', name: 'Writer', handle: 'writer', avatarUrl: null }
const answer: ConversationMessageView = {
  id: 'm1', seq: 1, clientMessageId: null, role: 'AGENT', authorId: null, agentId: 'a1', kind: 'TEXT', body: { text: 'The last answer' },
  spoken: false, interrupted: false, operationId: null, turnId: 't1', queueState: null, createdAt: '2026-11-11T11:15:00.000Z',
} as ConversationMessageView

const Thread = ({ box }: { box: number }) => (
  <ThreadMessages
    messages={[answer]} waiting={[]} stream={null} running={false} agent={agent} hasMore={false} loadingOlder={false}
    onLoadOlder={() => {}} busy={false} onSendNow={() => {}} onCancel={() => {}} floatingHeight={box}
  />
)

/** The thread's view as a browser lays it out: 500 px tall over 2000 px of content, scrolled to `top`. */
function laidOut(el: HTMLElement, top: number) {
  let scrollTop = top
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => 500 })
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => 2000 })
  Object.defineProperty(el, 'scrollTop', { configurable: true, get: () => scrollTop, set: (v: number) => { scrollTop = Math.max(0, Math.min(1500, v)) } })
}

describe('the floating box growing over the thread', () => {
  it('moves the view up by as much as the box grew, so the last lines stay above it', () => {
    const { rerender } = render(<Thread box={120} />)
    const el = screen.getByTestId('thread-messages')
    laidOut(el, 1400)
    rerender(<Thread box={120} />)
    rerender(<Thread box={156} />)
    expect(el.scrollTop).toBe(1436)
  })

  it('moves nothing when the box shrinks', () => {
    const { rerender } = render(<Thread box={156} />)
    const el = screen.getByTestId('thread-messages')
    laidOut(el, 1400)
    rerender(<Thread box={156} />)
    rerender(<Thread box={120} />)
    expect(el.scrollTop).toBe(1400)
  })
})
