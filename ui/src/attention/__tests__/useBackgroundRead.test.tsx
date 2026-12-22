// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FailureServer, useBackgroundRead, type BackgroundQuery } from '..'

const READ_AT = new Date(2026, 10, 11, 10, 42).getTime()

function Screen({ query, because, limit }: { query: BackgroundQuery; because?: string | ((error: unknown) => string); limit?: { staleAfterMs?: number; pollMs?: number } }) {
  const { nudge, stale, failedWithoutData } = useBackgroundRead(query, { what: 'The providers', because, ...limit })
  return <div data-testid="screen" data-stale={stale} data-empty={failedWithoutData}>{nudge}</div>
}

/** A failure as Wasp throws it: a status line for a message when the server wrote no words. */
const status = (statusCode: number, message?: string) =>
  Object.assign(new Error(message ?? `Request failed with status code ${statusCode}: POST http://hq/operations/x`), { statusCode, data: message ? { message } : undefined })

const q = (over: Partial<BackgroundQuery>): BackgroundQuery => ({ data: undefined, error: null, dataUpdatedAt: 0, refetch: vi.fn(), ...over })

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(READ_AT + 5_000) })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('useBackgroundRead @SC-1941', () => {
  it('shows nothing during the retries (no error yet), with or without data', () => {
    const { rerender } = render(<Screen query={q({})} />)
    expect(screen.queryByRole('status')).toBeNull()
    rerender(<Screen query={q({ data: [1], dataUpdatedAt: READ_AT })} />)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('after the retries with nothing on screen, says so in place of the content, with Try again', () => {
    const refetch = vi.fn()
    render(<Screen query={q({ error: new Error('down'), refetch })} />)
    expect(screen.getByRole('status').textContent).toContain('The providers could not be read')
    expect(screen.getByTestId('screen').dataset.empty).toBe('true')
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('says "HQ did not answer." only when no answer came: a network error, a timeout or a gateway', () => {
    const failed = (name: string) => Object.assign(new Error(`Request failed: POST http://hq/operations/x`), { name })
    const { rerender } = render(<Screen query={q({ error: failed('NetworkError') })} />)
    for (const error of [failed('NetworkError'), failed('TimeoutError'), new TypeError('Failed to fetch'), status(502)]) {
      rerender(<Screen query={q({ error })} />)
      expect(screen.getByRole('status').textContent).toBe('The providers could not be readHQ did not answer.Try again')
    }
  })

  it('a 500 is HQ’s own fault, and a 503 HQ explains keeps its words, each with Try again', () => {
    const { rerender } = render(<Screen query={q({ error: status(500) })} />)
    expect(screen.getByRole('status').textContent).toBe('The providers could not be readSomething went wrong in HQ.Try again')
    rerender(<Screen query={q({ error: status(503, 'HQ is moving.') })} />)
    expect(screen.getByRole('status').textContent).toBe('The providers could not be readHQ is moving.Try again')
  })

  it('a 403 and a 404 say what they are, in HQ’s words or plain ones, never the address, without Try again', () => {
    const { rerender } = render(<Screen query={q({ error: status(403, 'Only an admin may read this.') })} />)
    const says = (error: unknown) => { rerender(<Screen query={q({ error })} />); return screen.getByRole('status').textContent }
    expect(says(status(403, 'Only an admin may read this.'))).toBe('Only an admin may read this.')
    expect(says(status(403))).toBe('You do not have access to this.')
    expect(says(status(404))).toBe('This could not be found.')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('names the server the root gave', () => {
    render(<FailureServer name="the Fleet Console"><Screen query={q({ error: status(500) })} /></FailureServer>)
    expect(screen.getByRole('status').textContent).toContain('Something went wrong in the Fleet Console.')
  })

  it('says the cause the caller gives, as words or from the error', () => {
    const { rerender } = render(<Screen query={q({ error: new Error('down') })} />)
    rerender(<Screen query={q({ error: new Error('down') })} because="The Fleet Console did not answer." />)
    expect(screen.getByRole('status').textContent).toContain('The Fleet Console did not answer.')
    expect(screen.getByRole('status').textContent).not.toContain('HQ did not answer.')
    rerender(<Screen query={q({ error: new Error('boom') })} because={e => `Said: ${(e as Error).message}`} />)
    expect(screen.getByRole('status').textContent).toContain('Said: boom')
  })

  it('says a final answer in its own words, without Try again', () => {
    render(<Screen query={q({ error: Object.assign(new Error('There is no such page here.'), { statusCode: 404 }) })} />)
    expect(screen.getByRole('status').textContent).toBe('There is no such page here.')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('with older data on screen, says nothing until it is a minute old, then "Not up to date"', () => {
    render(<Screen query={q({ data: [1], dataUpdatedAt: READ_AT, error: new Error('down') })} />)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByTestId('screen').dataset.stale).toBe('false')
    expect(screen.getByTestId('screen').dataset.empty).toBe('false')
    act(() => { vi.advanceTimersByTime(56_000) })
    expect(screen.getByRole('status').textContent).toBe('Not up to date · read 10:42 · Try again')
    expect(screen.getByTestId('screen').dataset.stale).toBe('true')
  })

  it('clears on the next good read', () => {
    vi.setSystemTime(READ_AT + 120_000)
    const { rerender } = render(<Screen query={q({ data: [1], dataUpdatedAt: READ_AT, error: new Error('down') })} />)
    expect(screen.getByRole('status')).toBeTruthy()
    rerender(<Screen query={q({ data: [1, 2], dataUpdatedAt: READ_AT + 120_000, error: null })} />)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByTestId('screen').dataset.stale).toBe('false')
  })

  it('takes its own limit as how old the data may be, and for a poll two of its intervals when that is longer', () => {
    const old = (ms: number) => { vi.setSystemTime(READ_AT + ms); return q({ data: [1], dataUpdatedAt: READ_AT, error: new Error('down') }) }
    const { rerender } = render(<Screen query={old(15_000)} limit={{ staleAfterMs: 10_000 }} />)
    expect(screen.getByRole('status').textContent).toContain('Not up to date')
    rerender(<Screen query={old(15_000)} limit={{ staleAfterMs: 30_000 }} />)
    expect(screen.queryByRole('status')).toBeNull()
    // A poll every 60 s: a minute and a half is still one missed turn, two minutes is not.
    rerender(<Screen query={old(90_000)} limit={{ pollMs: 60_000 }} />)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByTestId('screen').dataset.stale).toBe('false')
    rerender(<Screen query={old(125_000)} limit={{ pollMs: 60_000 }} />)
    expect(screen.getByRole('status').textContent).toContain('Not up to date')
    // A short poll does not shorten the minute.
    rerender(<Screen query={old(30_000)} limit={{ pollMs: 5_000 }} />)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('says it once the limit passes while the screen is open', () => {
    render(<Screen query={q({ data: [1], dataUpdatedAt: READ_AT, error: new Error('down') })} limit={{ pollMs: 60_000 }} />)
    act(() => { vi.advanceTimersByTime(100_000) })
    expect(screen.queryByRole('status')).toBeNull()
    act(() => { vi.advanceTimersByTime(20_000) })
    expect(screen.getByRole('status').textContent).toContain('Not up to date')
  })
})
