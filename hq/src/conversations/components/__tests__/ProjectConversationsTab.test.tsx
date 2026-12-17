// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const h = vi.hoisted(() => ({
  query: { data: undefined as unknown, error: null as unknown, dataUpdatedAt: 0, refetch: () => undefined },
  agents: { data: [] as unknown, error: null as unknown, dataUpdatedAt: 0, refetch: () => undefined },
  open: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  getProjectConversations: 'getProjectConversations',
  getMyAgentConversations: 'getMyAgentConversations',
  useQuery: (op: string) => (op === 'getMyAgentConversations' ? h.agents : h.query),
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'sam' } }) }))
vi.mock('../../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: () => <i /> }))
vi.mock('../../../dock/useConversationInbox', () => ({ useConversationInbox: () => ({ inbox: { conversations: [] } }) }))
vi.mock('../../../dock/DockContext', () => ({ useDock: () => ({ startNew: vi.fn(), openConversation: h.open }) }))
vi.mock('../../../dock/useStartFromAddress', () => ({ useStartFromAddress: () => undefined }))
vi.mock('../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => <i /> }))
vi.mock('../../archive/ArchivedConversations', () => ({ ArchivedConversations: () => null }))

import { MINE_WORDS, NO_AGENT_CONVERSATIONS, ProjectConversationsTab } from '../ProjectConversationsTab'
import type { Place } from '../../../places/placeTypes'

const kernel = { id: 'k', name: 'Kernel', handle: 'kernel', avatarUrl: null }
const conv = (id: string, title: string, place: unknown, at: string) => ({
  id, title, place, agent: kernel, lastMessageAt: at, lastSeq: 1, lastLine: { by: 'agent', text: 'Made next day the default' },
  needsYou: 0, unread: 0, working: false, openedByMe: true,
})
const rows = [
  conv('c1', 'Checkout redesign', { kind: 'project', id: 'p1', key: 'SF', name: 'Storefront' }, '2026-11-27T10:53:00Z'),
  conv('c3', 'Pricing page', { kind: 'project', id: 'p1', key: 'SF', name: 'Storefront' }, '2026-11-25T10:00:00Z'),
  conv('c2', 'Launch timing', { kind: 'space' }, '2026-11-24T10:00:00Z'),
]
const place = { basePath: '/projects/SF' } as Place

function show() {
  return render(<MemoryRouter><ProjectConversationsTab place={place} project={{ id: 'p1', name: 'Storefront' }} /></MemoryRouter>)
}

beforeEach(() => {
  h.query = { data: rows, error: null, dataUpdatedAt: Date.now(), refetch: () => undefined }
  h.agents = { data: [], error: null, dataUpdatedAt: Date.now(), refetch: () => undefined }
  h.open.mockReset()
})
afterEach(cleanup)

describe("a project's Conversations tab @SC-2535", () => {
  it('My conversations: those homed here, newest first; one only worked in here is not listed (g2-future z3)', () => {
    show()
    expect(screen.getByText(MINE_WORDS)).toBeTruthy()
    const listed = screen.getAllByTestId('project-conversation-row')
    expect(listed.map(r => r.getAttribute('data-id'))).toEqual(['c1', 'c3'])
    expect(listed[0].textContent).toContain('Storefront · Kernel')
    expect(listed[0].textContent).toContain('Kernel: Made next day the default')
  })

  it('a row opens in the chat panel from this project’s list', () => {
    show()
    fireEvent.click(screen.getAllByTestId('project-conversation-row')[1])
    expect(h.open).toHaveBeenCalledWith('c3', '/projects/SF')
  })

  it('My agent conversations: its empty state, when there are none', () => {
    show()
    fireEvent.click(screen.getByRole('tab', { name: 'My agent conversations' }))
    expect(screen.getByTestId('agent-conversations-empty').textContent).toBe(NO_AGENT_CONVERSATIONS.title + NO_AGENT_CONVERSATIONS.hint)
    expect(screen.queryByTestId('project-conversation-row')).toBeNull()
  })

  it('My agent conversations: the count of those stopped at the limit, and a row opens from this project', () => {
    h.agents.data = [
      { conversationId: 'a1', title: 'Kernel on SF-14', taskKey: 'SF-14', exchanges: 4, cap: 20, stopped: false, lastMessageAt: '2026-11-27T10:00:00Z' },
      { conversationId: 'a2', title: 'Kernel on SF-9', taskKey: 'SF-9', exchanges: 20, cap: 20, stopped: true, lastMessageAt: '2026-11-24T10:00:00Z' },
    ]
    show()
    const tab = screen.getByRole('tab', { name: /My agent conversations/ })
    expect(tab.textContent).toBe('My agent conversations · 1')
    fireEvent.click(tab)
    const listed = screen.getAllByTestId('agent-conversation-row')
    expect(listed.map(r => r.getAttribute('data-id'))).toEqual(['a2', 'a1'])
    fireEvent.click(listed[1])
    expect(h.open).toHaveBeenCalledWith('a1', '/projects/SF')
  })

  it('none yet: says so', () => {
    h.query.data = []
    show()
    expect(screen.getByTestId('project-conversations-empty').textContent).toBe('No conversations of yours in Storefront yet.')
  })

  it('access lost (a final answer): the rows read before are gone at once, and the reason is said in their place', () => {
    h.query = { data: rows, error: Object.assign(new Error('Project not found'), { statusCode: 404 }), dataUpdatedAt: Date.now(), refetch: () => undefined }
    show()
    expect(screen.queryByTestId('project-conversation-row')).toBeNull()
    expect(screen.getByText('Project not found')).toBeTruthy()
  })

  it('a failed re-read that is not final keeps what was read', () => {
    h.query = { data: rows, error: Object.assign(new Error('HQ did not answer'), { statusCode: 503 }), dataUpdatedAt: Date.now(), refetch: () => undefined }
    show()
    expect(screen.getAllByTestId('project-conversation-row')).toHaveLength(2)
  })
})
