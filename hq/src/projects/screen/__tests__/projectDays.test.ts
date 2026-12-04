import { describe, it, expect } from 'vitest'
import { closedLine, dayValue, dayWords, datesLine, datesProblem, whenLine } from '../projectDays'

// A day hq stores at UTC midnight. Read through a time zone west of UTC it would be the day before.
const FEB_1 = new Date('2027-02-01T00:00:00.000Z')
const MAY_31 = '2027-05-31T00:00:00.000Z'

describe("a project's dates (S17) @SC-2308", () => {
  it('reads a stored day as that calendar day in any time zone', () => {
    expect(dayValue(FEB_1)).toBe('2027-02-01')
    expect(dayValue(MAY_31)).toBe('2027-05-31')
    expect(dayWords(FEB_1)).toBe('1 Feb 2027')
    expect(dayValue(null)).toBe('')
  })

  it('says the dates in one phrase, or Ongoing', () => {
    expect(datesLine(FEB_1, MAY_31)).toBe('1 Feb 2027 – 31 May 2027')
    expect(datesLine(FEB_1, null)).toBe('From 1 Feb 2027')
    expect(datesLine(null, MAY_31)).toBe('Until 31 May 2027')
    expect(datesLine(null, undefined)).toBe('Ongoing')
  })

  it('says a closed project is closed, never Ongoing, whatever its dates', () => {
    const closedAt = new Date(2026, 11, 4, 12)
    expect(whenLine({ closedAt })).toBe('Closed 4 Dec 2026')
    expect(whenLine({ startsOn: FEB_1, finishesOn: MAY_31, closedAt })).toBe('Closed 4 Dec 2026')
    expect(whenLine({ startsOn: FEB_1, closedAt: null })).toBe('From 1 Feb 2027')
    expect(whenLine({})).toBe('Ongoing')
  })

  it('refuses a finish before the start, and allows the same day', () => {
    expect(datesProblem('2027-05-01', '2027-02-01')).toContain('The finish is before the start')
    expect(datesProblem('2027-05-01', '2027-05-01')).toBeNull()
    expect(datesProblem('', '2027-05-01')).toBeNull()
  })

  it("writes the closed banner's words (N21)", () => {
    expect(closedLine(new Date(2026, 10, 30, 15, 0), 'Sam')).toBe('Closed on 30 Nov 2026 by Sam. Everything is kept and read-only.')
    expect(closedLine(new Date(2026, 10, 30, 15, 0), null)).toBe('Closed on 30 Nov 2026. Everything is kept and read-only.')
  })
})
