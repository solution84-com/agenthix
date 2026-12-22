// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { retryRead } from '../retry'

const failing = () => Object.assign(new Error('no'), { statusCode: 503 })

let hidden = true
const show = () => { hidden = false; document.dispatchEvent(new Event('visibilitychange')) }

beforeEach(() => {
  hidden = true
  vi.useFakeTimers()
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
})
afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(document, 'hidden')
})

describe('the quiet retry in a hidden tab @SC-1940', () => {
  it('waits out the delay, then waits for the tab to be shown before it tries again', async () => {
    const read = vi.fn().mockRejectedValueOnce(failing()).mockResolvedValue('ok')
    const done = retryRead(read)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(read).toHaveBeenCalledTimes(1)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(read).toHaveBeenCalledTimes(1)
    show()
    await expect(done).resolves.toBe('ok')
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('does not wait when the tab is shown, and stops waiting when it is told to', async () => {
    hidden = false
    const read = vi.fn().mockRejectedValueOnce(failing()).mockResolvedValue('ok')
    const done = retryRead(read)
    await vi.advanceTimersByTimeAsync(1200)
    await expect(done).resolves.toBe('ok')

    hidden = true
    const stopped = new AbortController()
    const again = vi.fn().mockRejectedValue(failing())
    const caught = retryRead(again, { signal: stopped.signal }).catch(e => e)
    await vi.advanceTimersByTimeAsync(5000)
    stopped.abort()
    expect(await caught).toBeInstanceOf(Error)
    expect(again).toHaveBeenCalledTimes(1)
  })
})
