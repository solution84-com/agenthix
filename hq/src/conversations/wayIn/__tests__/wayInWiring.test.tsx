// @vitest-environment jsdom
/**
 * Where the cards are drawn: a PLATFORM NOTICE carrying `wayIn` reaches the thread as a message of its own (no turn
 * block takes it) and `MessageItem` draws the card; any other NOTICE stays its quiet line. The project admin's request
 * under Needs you carries its two answers.
 */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'
import type { NotificationItem } from '@agenthix/core'

vi.mock('wasp/client/operations', () => ({
  useQuery: () => ({ data: { mayAdd: true, mayAsk: false, mayBringIn: false, reason: null }, error: null, refetch: vi.fn() }),
  useAction: () => vi.fn(),
  getWayInFacts: 'getWayInFacts', answerWayIn: vi.fn(), answerAgentJoinRequest: vi.fn(),
  approveManifest: 'approveManifest', getTaskByKey: vi.fn(), getTaskSession: vi.fn(), getSessionPendingManifest: vi.fn(),
  getNotifications: 'getNotifications', getMyRuns: 'getMyRuns',
  getUserSettings: 'getUserSettings', getConversationPlaces: 'getConversationPlaces', getCopyPlaces: 'getCopyPlaces',
}))
vi.mock('../../../shared/hooks/useAgentImageUrl', () => ({ useAgentImageUrl: () => null }))

import { MessageItem } from '../../components/MessageItem'
import { threadItems } from '../../hooks/threadBlocks'
import { NotificationRow } from '../../../shared/components/NotificationPanel/NotificationRow'
import { AGENT_JOIN_REQUEST_TYPE } from '../../../notifications/notificationKinds'

afterEach(cleanup)

const notice = (body: Record<string, unknown>): ConversationMessageView => ({
  id: 'm9', seq: 9, clientMessageId: null, role: 'PLATFORM', authorId: null, agentId: null, kind: 'NOTICE', body,
  spoken: false, interrupted: false, operationId: null, turnId: 't1', queueState: null, createdAt: '2026-11-27T10:00:00.000Z',
} as ConversationMessageView)
const CARD = {
  text: "Kernel can't access Storefront. Add Kernel to Storefront?",
  wayIn: { state: 'offered', agentId: 'k', agentName: 'Kernel', projectId: 'p1', projectName: 'Storefront', askerId: 'sam', bringIn: [] },
}
const work = { conversationId: 'c1' } as never

describe('the way-in card in the thread', () => {
  it("is a message of its own, though hq wrote it with the refused turn's id", () => {
    const { items } = threadItems([notice(CARD)], { liveTurnId: null })
    expect(items.map((i) => i.kind)).toEqual(['message'])
  })

  it('MessageItem draws the card for a NOTICE with wayIn, and the quiet line for any other', () => {
    render(<MessageItem message={notice(CARD)} agent={null} work={work} />)
    expect(screen.getByTestId('way-in-card').textContent).toContain('Add to Storefront')
    cleanup()
    render(<MessageItem message={notice({ text: 'Kernel was added to Storefront. Ask again to start the work there.' })} agent={null} work={work} />)
    expect(screen.queryByTestId('way-in-card')).toBeNull()
    expect(screen.getByText('Kernel was added to Storefront. Ask again to start the work there.')).toBeTruthy()
  })
})

describe("the admin's request under Needs you", () => {
  it('carries Add to Storefront and Not now', () => {
    const n: NotificationItem = {
      id: 'n1', type: AGENT_JOIN_REQUEST_TYPE, title: 'Add Kernel to Storefront?', body: 'Someone in a conversation asked for Kernel to work in Storefront.',
      actionLabel: 'Add to Storefront', actionUrl: null, status: 'unread', createdAt: new Date(), dismissible: true, task: null,
      detail: 'Someone in a conversation asked for Kernel to work in Storefront.', command: null,
    }
    render(<MemoryRouter><NotificationRow n={n} needsYou onOpenRequest={vi.fn()} onDismiss={vi.fn()} /></MemoryRouter>)
    expect(screen.getByRole('button', { name: 'Add to Storefront' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Not now' })).toBeTruthy()
  })
})
