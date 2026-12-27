import { describe, expect, it } from 'vitest'
import { awayWords, dayWords, localDay, sinceWords, taskHref } from '../overviewWords'

const NOW = new Date(2030, 0, 10, 12)

describe('days and how far off they are', () => {
  it('reads the day of the person, not of UTC', () => expect(localDay(new Date(2030, 0, 9, 23, 30))).toBe('2030-01-09'))
  it.each([['2030-01-10', 'today'], ['2030-01-11', 'in 1 day'], ['2030-01-07', '3 days ago'], ['2030-04-11', 'in 13 weeks'], ['2031-01-12', 'in a year'], ['2032-01-12', 'in 2 years']])('%s is %s', (day, says) => {
    expect(awayWords(day, '2030-01-10')).toBe(says)
  })
  it('adds the year only to a day more than a year off', () => {
    expect(dayWords('2030-12-17', '2030-01-10')).toBe('17 Dec')
    expect(dayWords('2031-12-17', '2030-01-10')).toBe('17 Dec 2031')
  })
  it.each([[0, 'just now'], [1, '1 minute ago'], [90, '1 hour ago'], [60 * 47, '47 hours ago'], [60 * 72, '3 days ago']])('%i minutes is %s', (m, says) => {
    expect(sinceWords(new Date(NOW.getTime() - m * 60_000), NOW)).toBe(says)
  })
})

describe('where it opens @SC-2441', () => {
  it("opens another project's task in that project, and Your space's in Your space", () => {
    expect(taskHref('/space', 'ME', 'ME-2')).toBe('/space?tool=tasks&task=ME-2')
    expect(taskHref('/projects/WEB', 'WEB', 'SHOP-52', true)).toBe('/projects/SHOP?tool=tasks&task=SHOP-52&at=waiting')
  })
})
