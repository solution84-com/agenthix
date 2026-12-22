// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useBackgroundRead, type BackgroundQuery } from '..'

const READ_AT = new Date(2026, 10, 11, 10, 42).getTime()

function Screen({ query, because, limit }: { query: BackgroundQuery; because?: string | ((error: unknown) => string); limit?: { staleAfterMs?: number; pollMs?: number } }) {
  const { nudge, stale, failedWithoutData } = useBackgroundRead(query, { what: 'The providers', because, ...limit })
  return <div data-testid="screen" data-stale={stale} data-empty={failedWithoutData}>{nudge}</div>
}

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

  it('says "HQ did not answer." unless the caller gives the cause, as words or from the error', () => {
    const { rerender } = render(<Screen query={q({ error: new Error('down') })} />)
    expect(screen.getByRole('status').textContent).toContain('HQ did not answer.')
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
