/** A task's plan (adr-0098): its dates. */
import { describe, it, expect } from 'vitest'
import { planDates } from '../planSpan'

const day = (s: string) => new Date(`${s}T00:00:00.000Z`)

describe('planDates @SC-552', () => {
  it('reads date strings as days', () => {
    expect(planDates({ planStart: '2026-10-08', planFinish: '2026-10-10' })).toEqual({ planStart: day('2026-10-08'), planFinish: day('2026-10-10') })
  })
  it('keeps what is not given, and clears what is null', () => {
    expect(planDates({ planStart: null })).toEqual({ planStart: null })
    expect(planDates({})).toEqual({})
  })
  it('refuses a finish before the start, and a date that is not one', () => {
    expect(() => planDates({ planStart: '2026-10-10', planFinish: '2026-10-08' })).toThrow(/finish/)
    expect(() => planDates({ planStart: 'soon' })).toThrow(/date/)
  })
})
