// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WaitNotice } from '../WaitNotice'
import { lockWords } from '../waitWords'

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-11-07T14:05:00Z') }) })
afterEach(() => { cleanup(); vi.useRealTimers() })

it('is a line that stops nobody, and keeps up with the time while the page is open', () => {
  render(<WaitNotice words={now => lockWords('Storefront', { since: '2026-11-07T14:02:00Z' }, now, 'UTC')} />)
  expect(screen.getByRole('status').textContent).toContain('This usually takes a few minutes.')
  expect(screen.queryByRole('dialog')).toBeNull()
  act(() => { vi.advanceTimersByTime(8 * 60_000) })
  expect(screen.getByRole('status').textContent).toContain('is locked since 14:02')
  expect(screen.getByRole('status').textContent).not.toContain('usually')
})
