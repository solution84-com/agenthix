// @vitest-environment jsdom
/** The chat's message box floats over the thread (the owner's finding 17): the thread keeps room at its end, and the round ↓ rides above the box. */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'

vi.mock('wasp/client/operations', () => ({ useQuery: () => ({ data: undefined }), getUserSettings: 'getUserSettings' }))
vi.mock('../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))

import { ThreadMessages } from '../ThreadMessages'
import { ACTIONS_PX, REST_GAP } from '../threadScroll'

afterEach(cleanup)

const agent = { id: 'a1', name: 'Kernel', handle: 'kernel', avatarUrl: null }
const answer: ConversationMessageView = {
  id: 'm1', seq: 1, clientMessageId: null, role: 'AGENT', authorId: null, agentId: 'a1', kind: 'TEXT', body: { text: 'Answer' },
  spoken: false, interrupted: false, operationId: null, turnId: 't1', queueState: null, createdAt: '2026-10-16T11:15:00.000Z',
} as ConversationMessageView

const thread = (floatingHeight?: number, running = false) => (
  <ThreadMessages
    messages={[answer]} waiting={[]} stream={null} running={running} agent={agent} hasMore={false} loadingOlder={false}
    onLoadOlder={() => {}} busy={false} onSendNow={() => {}} onCancel={() => {}} floatingHeight={floatingHeight}
  />
)

describe('the thread under the floating box @SC-1916 @SC-1923', () => {
  it('keeps the box’s height and the usual gap at its end at rest', () => {
    expect(REST_GAP).toBe(20)
    render(thread(120))
    expect(screen.getByTestId('thread-end-space').style.paddingBottom).toBe(`${120 + REST_GAP}px`)
  })

  it('keeps the usual gap with no box over it', () => {
    render(thread())
    expect(screen.getByTestId('thread-end-space').style.paddingBottom).toBe(`${REST_GAP}px`)
  })

  it('keeps the box’s height, one line and the usual gap while a typed reply runs: the line its buttons will take', () => {
    render(thread(120, true))
    expect(screen.getByTestId('thread-end-space').style.paddingBottom).toBe(`${120 + REST_GAP + ACTIONS_PX}px`)
  })

  it('lifts the round ↓ above the box', () => {
    render(thread(120))
    const box = screen.getByTestId('thread-messages')
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 2000 })
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 500 })
    act(() => { fireEvent.wheel(box, { deltaY: -40 }) })
    expect(screen.getByTestId('jump-to-latest').style.bottom).toBe('132px')
  })

  it('sits at the thread’s right edge, never in the middle over the cards and messages', () => {
    render(thread(120))
    const box = screen.getByTestId('thread-messages')
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 2000 })
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 500 })
    act(() => { fireEvent.wheel(box, { deltaY: -40 }) })
    const cls = screen.getByTestId('jump-to-latest').className
    expect(cls).toContain('right-3')
    expect(cls).not.toContain('left-1/2')
  })
})

import { ConversationHeader } from '../ConversationHeader'

describe('the conversation’s header', () => {
  it('is one bar: picture, then the title over where and with whom, then ⋯, with a hairline the panel’s full width under it, not inside the bar', () => {
    render(<ConversationHeader title="A very long title" avatar={<i data-testid="av" />} line="Storefront · Mia and Kernel" tools={<u data-testid="tl" />} />)
    const bar = screen.getByTestId('conversation-header')
    const order = [...bar.querySelectorAll('[data-testid="av"],[data-testid="conversation-header-title"],[data-testid="conversation-header-line"],[data-testid="tl"]')].map((e) => e.getAttribute('data-testid'))
    expect(order).toEqual(['av', 'conversation-header-title', 'conversation-header-line', 'tl'])
    expect(screen.getByTestId('conversation-header-title').className).toContain('font-medium')
    expect(screen.getByTestId('conversation-header-title').className).toContain('text-text-primary')
    expect(screen.getByTestId('conversation-header-line').className).toContain('text-text-muted')
    expect(screen.getByTestId('conversation-header-line').textContent).toBe('Storefront · Mia and Kernel')
    expect(screen.getByTestId('conversation-header-title').getAttribute('title')).toBe('A very long title')
    expect(bar.className).not.toMatch(/border-b/)
    expect(bar.parentElement?.className ?? '').toMatch(/border-b/)
  })
})
