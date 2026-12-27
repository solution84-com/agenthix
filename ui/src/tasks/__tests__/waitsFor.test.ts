import { describe, expect, it } from 'vitest'
import { waitsForWords } from '../waitsFor'

describe('whom a task waits for, in words @SC-2659', () => {
  it('names the reader first, and counts the rest beyond three', () => {
    expect(waitsForWords({ you: true, others: [] })).toBe('Waiting for you')
    expect(waitsForWords({ you: true, others: ['Sam'] })).toBe('Waiting for you and Sam')
    expect(waitsForWords({ you: false, others: ['Sam', 'Priya', 'Jo'] })).toBe('Waiting for Sam, Priya and Jo')
    expect(waitsForWords({ you: true, others: ['Sam', 'Priya', 'Jo'] })).toBe('Waiting for you, Sam and 2 others')
  })
})
