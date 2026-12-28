import { describe, expect, it } from 'vitest'
import { parseText, TEXT_MAX, toldToAgents } from '../words'

const none = { aroundWhen: null, aroundWhenChangedAt: null, howToWork: null, howToWorkChangedAt: null }

describe('what agents are told about a person @SC-2671', () => {
  it('is nothing when they wrote nothing', () => expect(toldToAgents('Avery', none, 'Australia/Sydney')).toBeNull())
  it('is their words, with when they changed on their own clock', () => {
    const at = new Date('2026-12-20T22:10:00Z')
    expect(toldToAgents('Avery', { aroundWhen: '9 to 5', aroundWhenChangedAt: at, howToWork: 'One question at a time', howToWorkChangedAt: at }, 'Australia/Sydney')).toBe(
      'When Avery is around, changed Mon 21 Dec 2026, 09:10:\n9 to 5\n\nHow to work with Avery, changed Mon 21 Dec 2026, 09:10:\nOne question at a time')
    expect(toldToAgents('Avery', { ...none, aroundWhen: '9 to 5', aroundWhenChangedAt: at }, null)).toBe('When Avery is around, changed Sun 20 Dec 2026, 22:10 UTC:\n9 to 5')
  })
})

describe('a text given @SC-2671', () => {
  it('leaves, clears or replaces', () => {
    expect(parseText(undefined, 'It')).toBeUndefined()
    expect([parseText(null, 'It'), parseText('  ', 'It')]).toEqual([null, null])
    expect(parseText(' 9 to 5 ', 'It')).toBe('9 to 5')
  })
  it('is text, and short', () => {
    expect(parseText(5, 'It')).toHaveProperty('refusal')
    expect(parseText('x'.repeat(TEXT_MAX + 1), 'It')).toHaveProperty('refusal')
  })
})
