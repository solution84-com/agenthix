// @vitest-environment jsdom
/** The asks on a task's Now, wired to hq: the cards, and Stop waiting with each refused or failed press (handler 1). */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { AgentAskCard } from '@agenthix/core'

const h = vi.hoisted(() => ({
  query: { data: undefined as unknown, error: null as unknown, dataUpdatedAt: 0, refetch: vi.fn() },
  open: vi.fn(), options: [] as unknown[],
}))
vi.mock('wasp/client/operations', () => ({
  getAgentAskCards: 'getAgentAskCards',
  useQuery: (_q: unknown, _a: unknown, o: unknown) => { h.options.push(o); return h.query },
}))
vi.mock('../../../../dock/DockContext', () => ({ useDock: () => ({ openConversation: h.open }) }))
const sock = vi.hoisted(() => ({ listeners: new Map<string, (d: unknown) => void>(), connected: true }))
vi.mock('wasp/client/webSocket', () => ({
  useSocket: () => ({ socket: {}, isConnected: sock.connected }),
  useSocketListener: (event: string, fn: (d: unknown) => void) => { sock.listeners.set(event, fn) },
}))

import { TaskAgentAsks, pressRefusal } from '../TaskAgentAsks'
import { WAITING_NO_CARDS } from '../agentAskWords'

const card = (over: Partial<AgentAskCard> = {}): AgentAskCard => ({
  id: 'ask1', state: 'ASKED', askingAgent: 'Kernel', askedAgent: 'Architect', person: 'Mia', place: 'Storefront',
  line: 'Kernel asked Architect in Storefront. Waiting for the answer · Kernel’s run is paused.',
  failure: null, conversationId: 'c1', askedAt: '2026-11-27T11:31:00Z', ...over,
})

const httpError = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode, data: { message } })

function show(onChanged = vi.fn(), waiting: 'agent' | 'person' | null = 'agent') {
  render(
    <MemoryRouter>
      <TaskAgentAsks taskId="t1" projectKey="SF" version="RUN_BLOCKED|x" waiting={waiting} onChanged={onChanged} />
    </MemoryRouter>,
  )
  return onChanged
}

beforeEach(() => {
  h.query = { data: [card()], error: null, dataUpdatedAt: Date.now(), refetch: vi.fn() }
  h.open.mockReset()
  h.options = []
})
afterEach(cleanup)

describe('the cards @SC-2295', () => {
  it('offer no approval: an answer is never held for anyone', () => {
    h.query.data = [card(), card({ id: 'done', state: 'ANSWERED', line: 'Kernel asked Architect in Storefront, and carried on with the answer.' })]
    show()
    expect(document.body.textContent).not.toMatch(/Read it first|Let it in|Keep it out/)
  })

  it('open the agent conversation where hq gives it', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Open the agent conversation' }))
    await waitFor(() => expect(h.open).toHaveBeenCalledWith('c1', null))
  })
})

describe('stop waiting (Dismiss on a task waiting for an answer)', () => {
  const asked = () => [card()]
  function showStop(stop: () => Promise<void>, onChanged = vi.fn()) {
    render(
      <MemoryRouter>
        <TaskAgentAsks taskId="t1" projectKey="SF" version="v" waiting="agent" onChanged={onChanged} agentName="Kernel" onStopWaiting={stop} />
      </MemoryRouter>,
    )
    return onChanged
  }

  it('asks first, naming who waits for whom, then stops waiting and reads the task again', async () => {
    h.query.data = asked()
    const stop = vi.fn().mockResolvedValue(undefined)
    const changed = showStop(stop)
    fireEvent.click(screen.getByRole('button', { name: 'Stop waiting' }))
    expect(stop).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Kernel is waiting for Architect’s answer. Stop waiting? The answer, if it comes, won’t reach this task.')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Stop waiting' }))
    await waitFor(() => expect(stop).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(changed).toHaveBeenCalled())
  })

  it('HQ not answering: says so, nothing was changed, Try again presses it again', async () => {
    h.query.data = asked()
    const stop = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(undefined)
    const changed = showStop(stop)
    fireEvent.click(screen.getByRole('button', { name: 'Stop waiting' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Stop waiting' }))
    const dialog = await screen.findByTestId('attention-text')
    expect(dialog.textContent).toContain('HQ did not answer. Nothing was changed.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(stop).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(changed).toHaveBeenCalled())
  })

  it('Cancel changes nothing', () => {
    h.query.data = asked()
    const stop = vi.fn()
    showStop(stop)
    fireEvent.click(screen.getByRole('button', { name: 'Stop waiting' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(stop).not.toHaveBeenCalled()
  })

  it('refused because the answer came first: hq’s words, no Try again, and the task read again', async () => {
    h.query.data = asked()
    const stop = vi.fn().mockRejectedValue(httpError(409, 'The task is no longer waiting: its answer came first, and it carries on with it. Nothing was changed.'))
    const changed = showStop(stop)
    fireEvent.click(screen.getByRole('button', { name: 'Stop waiting' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Stop waiting' }))
    const dialog = await screen.findByTestId('attention-text')
    expect(dialog.textContent).toContain('its answer came first')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(changed).toHaveBeenCalled()
  })

  it('is not offered to someone who may not change the task, nor on a task that does not wait', () => {
    h.query.data = asked()
    show()
    expect(screen.queryByRole('button', { name: 'Stop waiting' })).toBeNull()
    cleanup()
    render(<MemoryRouter><TaskAgentAsks taskId="t1" projectKey="SF" version="v" waiting={null} onChanged={vi.fn()} agentName="Kernel" onStopWaiting={vi.fn()} /></MemoryRouter>)
    expect(screen.queryByRole('button', { name: 'Stop waiting' })).toBeNull()
  })
})

describe('what Now shows', () => {
  it('the task waits but no card is read yet: it says it waits for an answer', () => {
    h.query.data = []
    show()
    expect(screen.getByText(WAITING_NO_CARDS)).toBeTruthy()
  })

  it('the task waits for a person’s answer: says so, and what stopping does with the question', () => {
    h.query.data = []
    render(<MemoryRouter><TaskAgentAsks taskId="t1" projectKey="SF" version="v" waiting="person" onChanged={vi.fn()} agentName="Kernel" onStopWaiting={vi.fn()} /></MemoryRouter>)
    expect(screen.getByText('Waiting for an answer to its question. Kernel carries on once it has one.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Stop waiting' }))
    expect(document.body.textContent).toContain('The question stays open, and Kernel gets the answer the next time it runs this task.')
  })

  it('nothing at all on a task with no asks that is not waiting', () => {
    h.query.data = []
    show(vi.fn(), null)
    expect(screen.queryByTestId('agent-asks')).toBeNull()
    expect(screen.queryByText(WAITING_NO_CARDS)).toBeNull()
  })

  it('open asks first', () => {
    h.query.data = [
      card({ id: 'old', state: 'ANSWERED', line: 'Kernel asked Architect in Storefront, and carried on with the answer.' }),
      card({ id: 'new' }),
    ]
    show()
    expect(screen.getAllByTestId(/agent-ask-/).map(e => e.getAttribute('data-ask'))).toEqual(['new', 'old'])
  })
})

describe('reading the cards', () => {
  it('a final answer drops every card at once', () => {
    h.query = { data: [card()], error: Object.assign(new Error('Task not found'), { statusCode: 404 }), dataUpdatedAt: Date.now(), refetch: vi.fn() }
    show(vi.fn(), null)
    expect(screen.queryByTestId('agent-ask-line')).toBeNull()
    expect(document.body.textContent).not.toContain('Storefront')
  })

  it('reads again when hq says one of this task’s asks changed, and on no beat', () => {
    show()
    expect(h.options.every(o => o === undefined || !(o as { refetchInterval?: unknown }).refetchInterval)).toBe(true)
    h.query.refetch.mockClear()
    sock.listeners.get('agentAskChanged')!({ taskId: 'another-task', askId: 'x' })
    expect(h.query.refetch).not.toHaveBeenCalled()
    sock.listeners.get('agentAskChanged')!({ taskId: 't1', askId: 'ask1' })
    expect(h.query.refetch).toHaveBeenCalledTimes(1)
  })
})

describe('pressRefusal', () => {
  it('a final answer is hq’s words alone', () => {
    expect(pressRefusal(httpError(409, 'The task is no longer waiting'))).toEqual({ title: 'The task is still waiting', text: 'The task is no longer waiting.', final: true })
  })
})
