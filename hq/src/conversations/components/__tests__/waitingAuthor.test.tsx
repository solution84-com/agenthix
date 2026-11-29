// @vitest-environment jsdom
/** A message waiting behind a reply is its author's: another person's is named and offers no Send now or Cancel. */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'

vi.mock('wasp/client/operations', () => ({ useQuery: () => ({ data: undefined }), getUserSettings: 'getUserSettings' }))
vi.mock('../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))

import { ThreadMessages } from '../ThreadMessages'

afterEach(cleanup)

const agent = { id: 'a1', name: 'Kernel', handle: 'kernel', avatarUrl: null }
const waitingBy = (id: string, authorId: string, text: string): ConversationMessageView => ({
  id, seq: 2, clientMessageId: null, role: 'PERSON', authorId, agentId: null, kind: 'TEXT', body: { text },
  spoken: false, interrupted: false, operationId: null, turnId: null, queueState: 'WAITING', createdAt: '2026-11-27T10:00:00.000Z',
} as ConversationMessageView)

describe('a message waiting behind a reply', () => {
  it('is the viewer\'s own, with Send now and Cancel, only when they wrote it; another person\'s is named, with neither', () => {
    render(
      <ThreadMessages
        messages={[]} waiting={[waitingBy('w1', 'mia', 'From Mia'), waitingBy('w2', 'sam', 'From Sam')]} stream={null} running agent={agent}
        hasMore={false} loadingOlder={false} onLoadOlder={() => {}} busy={false} onSendNow={() => {}} onCancel={() => {}}
        work={{ conversationId: 'c1', myId: 'sam', people: [{ id: 'mia', name: 'Mia Novak', avatarUrl: null }, { id: 'sam', name: 'Sam', avatarUrl: null }] }}
      />,
    )
    const mine = screen.getByTestId('waiting-message')
    expect(mine.textContent).toContain('From Sam')
    expect(mine.textContent).toContain('You')
    const hers = screen.getByText('From Mia').closest('[data-testid="person-message"]')!
    expect(hers.textContent).toContain('Mia Novak')
    expect(hers.textContent).not.toContain('Send now')
    expect(screen.getAllByRole('button', { name: 'Send now' })).toHaveLength(1)
  })
})
