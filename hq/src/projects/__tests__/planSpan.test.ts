/** A task's plan (adr-0098): its dates, and its span with its subtasks'. */
import { describe, it, expect } from 'vitest'
import { spanWithSubtasks, planDates } from '../planSpan'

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

describe('spanWithSubtasks @SC-554', () => {
  it('is the epic\'s own plan when it has one', () => {
    expect(spanWithSubtasks({ planStart: day('2026-10-01'), planFinish: day('2026-10-31') }, [
      { planStart: day('2026-09-01'), planFinish: day('2026-12-01') },
    ])).toEqual({ start: day('2026-10-01'), finish: day('2026-10-31'), fromTasks: false })
  })
  it('is the span of its tasks\' plans when it has none', () => {
    expect(spanWithSubtasks({ planStart: null, planFinish: null }, [
      { planStart: day('2026-10-05'), planFinish: day('2026-10-07') },
      { planStart: null, planFinish: day('2026-10-20') },
      { planStart: day('2026-10-02'), planFinish: null },
      { planStart: null, planFinish: null },
    ])).toEqual({ start: day('2026-10-02'), finish: day('2026-10-20'), fromTasks: true })
  })
  it('is nothing when neither it nor its tasks have a plan', () => {
    expect(spanWithSubtasks({ planStart: null, planFinish: null }, [{ planStart: null, planFinish: null }])).toBeNull()
  })
  it('fills the end it lacks from its tasks', () => {
    expect(spanWithSubtasks({ planStart: day('2026-10-01'), planFinish: null }, [
      { planStart: day('2026-10-05'), planFinish: day('2026-10-09') },
    ])).toEqual({ start: day('2026-10-01'), finish: day('2026-10-09'), fromTasks: false })
  })
})
