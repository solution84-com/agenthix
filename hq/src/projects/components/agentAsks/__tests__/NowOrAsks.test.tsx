// @vitest-environment jsdom
/** A task's Now while it waits for another agent's answer: its asks alone, never a failure with Dismiss. */
import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { NowOrAsks } from '../NowOrAsks'
import { WAITING_FOR_ANSWER_REASON } from '../agentAskWords'

afterEach(cleanup)

const now = <button type="button">Dismiss</button>
const asks = <p>the asks</p>

describe("a task's Now and its asks", () => {
  it('waiting for an answer: the asks, and no Dismiss', () => {
    render(<NowOrAsks task={{ runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_ANSWER_REASON }} now={now} asks={asks} />)
    expect(screen.getByText('the asks')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
  })

  it('anything else: Now, then the asks', () => {
    render(<NowOrAsks task={{ runState: 'RUN_FAILED', runStateReason: 'It failed' }} now={now} asks={asks} />)
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy()
    expect(screen.getByText('the asks')).toBeTruthy()
  })
})
