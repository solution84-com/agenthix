import { describe, it, expect } from 'vitest'
import { greeting } from '../homeText'

describe('greeting @SC-509', () => {
  it('greets by the time of day', () => {
    expect(greeting(new Date(2026, 9, 6, 5, 0), 'Avery')).toBe('Good morning, Avery')
    expect(greeting(new Date(2026, 9, 6, 11, 59), 'Avery')).toBe('Good morning, Avery')
    expect(greeting(new Date(2026, 9, 6, 12, 0), 'Avery')).toBe('Good afternoon, Avery')
    expect(greeting(new Date(2026, 9, 6, 17, 59), 'Avery')).toBe('Good afternoon, Avery')
    expect(greeting(new Date(2026, 9, 6, 18, 0), 'Avery')).toBe('Good evening, Avery')
    expect(greeting(new Date(2026, 9, 6, 2, 0), 'Avery')).toBe('Good evening, Avery')
  })

  it('greets without a name when there is none', () => {
    expect(greeting(new Date(2026, 9, 6, 14, 0), null)).toBe('Good afternoon')
  })
})
