// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const h = vi.hoisted(() => ({ exchange: vi.fn() }))
vi.mock('wasp/client/operations', () => ({ exchangeMobileAuthToken: (a: unknown) => h.exchange(a) }))

import { MobileConnectPage } from './MobileConnectPage'

const noAnswer = Object.assign(new Error('Request failed due to a network error: POST http://hq/operations/x'), { name: 'NetworkError' })
const open = () => render(<MemoryRouter initialEntries={['/mobile-connect?token=t1']}><MobileConnectPage /></MemoryRouter>)

beforeEach(() => { h.exchange.mockReset(); localStorage.clear() })
afterEach(cleanup)

describe('the phone\'s connect page @SC-094', () => {
  it('asks once with a code that works once, and asks again only when the person presses Try again', async () => {
    vi.useFakeTimers()
    try {
      h.exchange.mockRejectedValueOnce(noAnswer).mockResolvedValue({ sessionId: 's1' })
      open()
      await vi.advanceTimersByTimeAsync(20_000)
      expect(h.exchange).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
    expect((await screen.findByRole('status')).textContent).toMatch(/The connection could not be read.*did not answer/)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Connected!')).toBeTruthy()
    expect(h.exchange).toHaveBeenCalledTimes(2)
  })

  it('says a used code as used, with no Try again', async () => {
    h.exchange.mockRejectedValue(Object.assign(new Error('Token already used'), { statusCode: 400 }))
    open()
    expect((await screen.findByRole('status')).textContent).toMatch(/already been used/)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})
