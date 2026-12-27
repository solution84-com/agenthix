// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { StaleLine } from '../StaleLine'

afterEach(cleanup)

it('says it once for all the reads that are old, and Try again reads each of those again', () => {
  const read = (stale: boolean) => { const retry = vi.fn(); return { stale, failedWithoutData: false, retry, nudge: stale ? <p>Not up to date <button onClick={retry}>Try again</button></p> : null } }
  const [fresh, one, two] = [read(false), read(true), read(true)]
  render(<StaleLine reads={[fresh, one, two]} />)
  expect(screen.getAllByText(/Not up to date/)).toHaveLength(1)
  fireEvent.click(screen.getByText(/Not up to date/))
  expect(two.retry).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect([fresh, one, two].map(r => r.retry.mock.calls.length)).toEqual([0, 1, 1])
})
