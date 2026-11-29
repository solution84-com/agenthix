// @vitest-environment jsdom
/** *My agent conversations* (agent conversations spec, *Where it is listed*): its rows, and a project no longer theirs. */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ query: { data: undefined as unknown, error: null as unknown, dataUpdatedAt: 0, refetch: () => undefined } }))
vi.mock('wasp/client/operations', () => ({ getMyAgentConversations: 'getMyAgentConversations', useQuery: () => h.query }))
vi.mock('../../../../dock/useConversationInbox', () => ({ useConversationInbox: () => ({ inbox: { conversations: [] } }) }))

import { MyAgentConversations, STOPPED_AT_LIMIT, agentRowLine, askStateWords, askedLine, useMyAgentConversations } from '../MyAgentConversations'

afterEach(cleanup)

function Shown() {
  return <MyAgentConversations list={useMyAgentConversations('p1')} openId={null} onOpen={() => undefined} />
}

const row = { conversationId: 'a1', title: 'Kernel on SF-9', taskKey: 'SF-9', exchanges: 20, cap: 20, stopped: true, lastMessageAt: '2026-11-24T10:00:00Z', ask: null, lastBy: null }

describe('My agent conversations @SC-2295', () => {
  it('a row: its task, its exchanges against the limit, and stopped at the limit', () => {
    h.query = { data: [row], error: null, dataUpdatedAt: Date.now(), refetch: () => undefined }
    render(<Shown />)
    const r = screen.getByTestId('agent-conversation-row')
    expect(r.textContent).toContain('from SF-9')
    expect(r.textContent).toContain('20 of 20 exchanges')
    expect(r.textContent).toContain(STOPPED_AT_LIMIT)
  })

  it('a project no longer theirs: every row goes at once, and it says so', () => {
    const e = Object.assign(new Error('Project not found'), { statusCode: 404 })
    h.query = { data: [row], error: e, dataUpdatedAt: Date.now(), refetch: () => undefined }
    render(<Shown />)
    expect(screen.queryByTestId('agent-conversation-row')).toBeNull()
    expect(document.body.textContent).toContain('This project is not available to you.')
  })

  it('a row says who asked whom, who wrote last, and how the newest ask stands (mock-up 08)', () => {
    h.query = { data: [{ ...row, stopped: false, exchanges: 4, ask: { state: 'ASKED', askingAgent: 'Kernel', askedAgent: 'Architect' }, lastBy: { kind: 'agent', name: 'Kernel' } }], error: null, dataUpdatedAt: Date.now(), refetch: () => undefined }
    render(<Shown />)
    const r = screen.getByTestId('agent-conversation-row')
    expect(r.textContent).toContain('Kernel asked Architect · from SF-9')
    expect(r.textContent).toContain('Kernel wrote last · 4 of 20 exchanges')
    expect(r.textContent).toContain('Waiting for Architect')
  })

  it('the ask’s state in words, for every state', () => {
    const ask = (state: string) => ({ state, askingAgent: 'Kernel', askedAgent: 'Architect' }) as never
    expect(askStateWords(ask('ASKED'))).toBe('Waiting for Architect')
    expect(askStateWords(ask('ANSWERED'))).toBe('Answered')
    expect(askStateWords(ask('FAILED'))).toBe('Architect did not answer')
    expect(askStateWords(ask('CANCELLED'))).toBe('Cancelled')
    expect(askedLine({ taskKey: null, ask: null })).toBe('')
  })

  it('a row with no task names only its exchanges', () => {
    expect(agentRowLine({ exchanges: 1, cap: 20, lastBy: null })).toBe('1 of 20 exchanges')
    expect(agentRowLine({ exchanges: 1, cap: 20, lastBy: { kind: 'person', personId: 'mia', name: 'Mia', you: true } })).toBe('You wrote last · 1 of 20 exchanges')
  })
})
