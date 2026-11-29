/** A channel's share of its turn's context: what it keeps after the main window, and the least a fold takes in. */
import { describe, expect, it } from 'vitest'
import { channelFoldWorthIt, channelKeep } from '../channelBudget'

describe("a channel's budget", () => {
  it('keeps what is left under the low mark after the main window its turn reads, and never less than nothing', () => {
    expect(channelKeep(1_000, 0)).toBe(300)
    expect(channelKeep(1_000, 200)).toBe(100)
    expect(channelKeep(1_000, 690)).toBe(0)
  })

  it('writes a fold at the marks only once there is a twentieth of the window to fold', () => {
    expect(channelFoldWorthIt(1_000, 49)).toBe(false)
    expect(channelFoldWorthIt(1_000, 50)).toBe(true)
  })
})
