// @vitest-environment jsdom
/** An agent's ask on its task (agent conversations spec), for each kind of viewer. */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { AgentAskCard } from '@agenthix/core'
import { AgentAskCardView, type AgentAskPresses } from '../AgentAskCardView'
import { OPEN_CONVERSATION, waitsForAnswer, WAITING_FOR_ANSWER_REASON, WAITING_FOR_PERSON_REASON } from '../agentAskWords'

afterEach(cleanup)

const card = (over: Partial<AgentAskCard> = {}): AgentAskCard => ({
  id: 'ask1', state: 'ASKED', askingAgent: 'Kernel', askedAgent: 'Architect', person: 'Mia', place: 'Storefront',
  line: 'Kernel asked Architect in Storefront. Waiting for the answer · Kernel’s run is paused.',
  failure: null, conversationId: 'c1', askedAt: '2026-11-27T11:31:00Z', ...over,
})

const presses = (): AgentAskPresses => ({ onOpenConversation: vi.fn() })

function show(c: AgentAskCard, p = presses()) {
  render(<AgentAskCardView card={c} presses={p} />)
  return p
}

describe('an open ask @SC-2295', () => {
  it('reads hq’s line, with nothing to answer: there is no approval to give', () => {
    show(card())
    expect(screen.getByTestId('agent-ask-line').textContent).toContain('Kernel asked Architect in Storefront. Waiting for the answer')
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual([OPEN_CONVERSATION])
    expect(document.body.textContent).not.toMatch(/Read it first|Let it in|Keep it out/)
  })

  it('for anyone else: hq’s line only, no place hq did not give', () => {
    show(card({ place: null, conversationId: null, line: 'Kernel asked Architect. Waiting for the answer · Kernel’s run is paused.' }))
    expect(screen.getByTestId('agent-ask-line').textContent).toBe('Kernel asked Architect. Waiting for the answer · Kernel’s run is paused.')
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})

describe('a failed ask', () => {
  const failure = { reason: 'no_model' as const, text: "Architect's project has no working model for Architect to answer with." }

  it('its person reads hq’s reason, as hq wrote it', () => {
    show(card({ state: 'FAILED', failure, line: 'Kernel asked Architect in Storefront, and carried on without the answer.' }))
    const failed = screen.getByTestId('agent-ask-failed')
    expect(failed.textContent).toContain('Architect did not answer')
    expect(failed.textContent).toContain(failure.text)
  })

  it('anyone hq gives no reason reads the line only', () => {
    show(card({ state: 'FAILED', failure: null, place: null, conversationId: null, line: 'Kernel asked Architect, and carried on without the answer.' }))
    expect(screen.queryByTestId('agent-ask-failed')).toBeNull()
    expect(screen.getByTestId('agent-ask-line').textContent).toBe('Kernel asked Architect, and carried on without the answer.')
  })
})

describe('the agent conversation', () => {
  it('is linked only where hq gives it', () => {
    const p = show(card({ state: 'ANSWERED', line: 'Kernel asked Architect in Storefront, and carried on with the answer.' }))
    fireEvent.click(screen.getByRole('button', { name: OPEN_CONVERSATION }))
    expect(p.onOpenConversation).toHaveBeenCalledWith('c1')
    cleanup()
    show(card({ state: 'ANSWERED', conversationId: null }))
    expect(screen.queryByRole('button', { name: OPEN_CONVERSATION })).toBeNull()
  })
})

describe('a task waiting for an answer', () => {
  it('is known by the reason hq writes', () => {
    expect(waitsForAnswer({ runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_ANSWER_REASON })).toBe('agent')
    expect(waitsForAnswer({ runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_PERSON_REASON })).toBe('person')
    expect(waitsForAnswer({ runState: 'RUN_BLOCKED', runStateReason: 'Waiting for approval' })).toBeNull()
    expect(waitsForAnswer({ runState: 'RUN_FAILED', runStateReason: WAITING_FOR_ANSWER_REASON })).toBeNull()
  })
})
