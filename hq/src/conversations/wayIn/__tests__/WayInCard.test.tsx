// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { WayIn } from '@agenthix/core'

const h = vi.hoisted(() => ({
  facts: { data: undefined as unknown, error: null as unknown, refetch: vi.fn() },
  answer: vi.fn(),
  show: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  getWayInFacts: 'getWayInFacts',
  answerWayIn: (...a: unknown[]) => h.answer(...a),
  useQuery: () => h.facts,
}))
vi.mock('@agenthix/ui/primitives', async (orig) => ({ ...(await orig<typeof import('@agenthix/ui/primitives')>()), useAttention: () => ({ show: h.show }) }))

import { WayInCard } from '../WayInCard'
import { ThreadNudgesContext, type ThreadNudges } from '../../hooks/useThreadNudges'

const TEXT = "Kernel can't access Storefront. Add Kernel to Storefront?"
const card = (over: Partial<WayIn> = {}): WayIn => ({
  state: 'offered', agentId: 'k', agentName: 'Kernel', projectId: 'p1', projectName: 'Storefront', askerId: 'sam', bringIn: [], ...over,
})
const draw = (w: WayIn, nudges: Pick<ThreadNudges, 'push' | 'clear'> | null = null) => render(
  <ThreadNudgesContext.Provider value={nudges}><WayInCard conversationId="c1" messageId="m1" text={TEXT} wayIn={w} /></ThreadNudgesContext.Provider>,
)

beforeEach(() => {
  h.facts = { data: { mayAdd: true, mayAsk: false, mayBringIn: true, reason: null }, error: null, refetch: vi.fn() }
  h.answer.mockReset().mockResolvedValue({ state: 'added' })
  h.show.mockReset()
})
afterEach(cleanup)

describe('the way-in card', () => {
  it("hq's words, then Bring Ledger in first and Add to Storefront", () => {
    draw(card({ bringIn: [{ agentId: 'l', name: 'Ledger' }] }))
    expect(screen.getByText(TEXT)).toBeTruthy()
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Bring Ledger in', 'Add to Storefront'])
  })

  it('Add to Storefront answers the card', async () => {
    draw(card())
    fireEvent.click(screen.getByRole('button', { name: 'Add to Storefront' }))
    await waitFor(() => expect(h.answer).toHaveBeenCalledWith({ conversationId: 'c1', messageId: 'm1', answer: 'add' }))
  })

  it('Bring Ledger in names the agent', async () => {
    draw(card({ bringIn: [{ agentId: 'l', name: 'Ledger' }] }))
    fireEvent.click(screen.getByRole('button', { name: 'Bring Ledger in' }))
    await waitFor(() => expect(h.answer).toHaveBeenCalledWith({ conversationId: 'c1', messageId: 'm1', answer: 'bring_in', bringInAgentId: 'l' }))
  })

  it('the asker who may not add: Ask a Storefront admin, then Waiting for a Storefront admin', () => {
    h.facts.data = { mayAdd: false, mayAsk: true, mayBringIn: false, reason: null }
    const { rerender } = draw(card())
    expect(screen.getByRole('button', { name: 'Ask a Storefront admin' })).toBeTruthy()
    h.facts.data = { mayAdd: false, mayAsk: false, mayBringIn: false, reason: 'Waiting for a Storefront admin.' }
    rerender(<ThreadNudgesContext.Provider value={null}><WayInCard conversationId="c1" messageId="m1" text={TEXT} wayIn={card({ state: 'asked' })} /></ThreadNudgesContext.Provider>)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByTestId('way-in-waiting').textContent).toContain('Waiting for a Storefront admin')
  })

  it("someone else's press reaches the card as a changed message: the viewer's facts are read again", () => {
    const { rerender } = draw(card())
    const before = h.facts.refetch.mock.calls.length
    rerender(<ThreadNudgesContext.Provider value={null}><WayInCard conversationId="c1" messageId="m1" text={TEXT} wayIn={card({ state: 'added' })} /></ThreadNudgesContext.Provider>)
    expect(h.facts.refetch.mock.calls.length).toBeGreaterThan(before)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('facts that could not be read offer nothing', () => {
    h.facts = { data: undefined, error: Object.assign(new Error('That card was not found.'), { statusCode: 404 }), refetch: vi.fn() }
    draw(card({ bringIn: [{ agentId: 'l', name: 'Ledger' }] }))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('a press that fails in the thread is a line after its last message, with Try again (handler 9)', async () => {
    h.answer.mockRejectedValue(Object.assign(new Error('You may not add agents to Storefront. Nothing was changed.'), { statusCode: 403 }))
    const nudges = { push: vi.fn<ThreadNudges['push']>(), clear: vi.fn<ThreadNudges['clear']>() }
    draw(card(), nudges)
    fireEvent.click(screen.getByRole('button', { name: 'Add to Storefront' }))
    await waitFor(() => expect(nudges.push).toHaveBeenCalled())
    expect(nudges.push.mock.calls[0][0]).toMatchObject({ key: 'way-in-m1-add', text: expect.stringContaining('Kernel was not added to Storefront') })
    expect(typeof nudges.push.mock.calls[0][0].retry).toBe('function')
    expect(h.show).not.toHaveBeenCalled()
  })

  it('outside a thread the same failure is the dialog (handler 1)', async () => {
    h.answer.mockRejectedValue(new Error('HQ did not answer'))
    draw(card())
    fireEvent.click(screen.getByRole('button', { name: 'Add to Storefront' }))
    await waitFor(() => expect(h.show).toHaveBeenCalled())
    expect(h.show.mock.calls[0][0]).toMatchObject({ title: 'Kernel was not added to Storefront' })
  })
})
