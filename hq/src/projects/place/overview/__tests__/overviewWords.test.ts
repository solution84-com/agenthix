import { describe, expect, it } from 'vitest'
import type { AttentionRow } from '../../../planning/overviewRead'
import { attentionWords, awayWords, dayWords, localDay, milestoneHref, sinceWords, taskHref, whoseMilestone } from '../overviewWords'

const NOW = new Date(2030, 0, 10, 12)
const task = { id: 't', key: 'WEB-4', title: 'Book the photographer' }
const agent = { id: 'a', name: 'Wren', handle: 'wren' }
const waiting = (patch: Partial<Extract<AttentionRow, { kind: 'waiting' }>>): AttentionRow =>
  ({ kind: 'waiting', task, agent, ask: 'approval', forYou: true, since: new Date(NOW.getTime() - 20 * 60_000), why: 'Awaiting tool approval', ...patch })

describe('why a row needs attention (RD14) @SC-2441', () => {
  it('says who asks, whose okay it is, and for how long', () => {
    expect(attentionWords(waiting({}), NOW)).toEqual({ pill: 'Waiting', tone: 'neutral', why: 'Wren asks for your okay · 20 minutes' })
    expect(attentionWords(waiting({ forYou: false }), NOW).why).toBe('Wren asks for an okay · 20 minutes')
  })
  it('says a question, a limit and a lost access apart', () => {
    expect(attentionWords(waiting({ ask: 'answer', why: null }), NOW).why).toBe('Wren asked you something · 20 minutes')
    expect(attentionWords(waiting({ ask: 'limit', why: 'stopped after 30 minutes.' }), NOW).why).toBe('Stopped after 30 minutes · 20 minutes')
    expect(attentionWords(waiting({ ask: 'access' }), NOW).why).toContain('Choose someone else')
  })
  it('names who changed the words of a held task, and says what is late, at risk, failed or without an agent', () => {
    expect(attentionWords({ kind: 'held', task, agent, changedBy: 'Leader', since: NOW }, NOW)).toEqual({ pill: 'Waiting for you', tone: 'neutral', why: 'Leader changed what it says' })
    expect(attentionWords({ kind: 'late', task, agent: null, due: '2030-01-08' }, NOW).why).toBe('Was due 8 Jan · no agent')
    expect(attentionWords({ kind: 'late', task, agent, due: '2030-01-08' }, NOW).why).toBe('Was due 8 Jan')
    expect(attentionWords({ kind: 'atRisk', task, why: 'A is due 2 days after B' }, NOW).why).toBe('A is due 2 days after B')
    expect(attentionWords({ kind: 'failed', task, agent, since: NOW, why: null }, NOW).why).toBe("Wren's run failed")
    expect(attentionWords({ kind: 'noAgent', task }, NOW).pill).toBe("Couldn't start")
  })
})

describe('days and how far off they are', () => {
  it('reads the day of the person, not of UTC', () => expect(localDay(new Date(2030, 0, 9, 23, 30))).toBe('2030-01-09'))
  it.each([['2030-01-10', 'today'], ['2030-01-11', 'in 1 day'], ['2030-01-07', '3 days ago'], ['2030-04-11', 'in 13 weeks'], ['2031-01-12', 'in a year'], ['2032-01-12', 'in 2 years']])('%s is %s', (day, says) => {
    expect(awayWords(day, '2030-01-10')).toBe(says)
  })
  it('adds the year only to a day more than a year off', () => {
    expect(dayWords('2030-12-17', '2030-01-10')).toBe('17 Dec')
    expect(dayWords('2031-12-17', '2030-01-10')).toBe('17 Dec 2031')
  })
  it.each([[0, 'just now'], [1, '1 minute'], [90, '1 hour'], [60 * 47, '47 hours'], [60 * 72, '3 days']])('%i minutes is %s', (m, says) => {
    expect(sinceWords(new Date(NOW.getTime() - m * 60_000), NOW)).toBe(says)
  })
})

describe('where it opens @SC-2441', () => {
  it("opens another project's task in that project, and Your space's in Your space", () => {
    expect(taskHref('/space', 'ME', 'ME-2')).toBe('/space?tool=tasks&task=ME-2')
    expect(taskHref('/projects/WEB', 'WEB', 'SHOP-52', true)).toBe('/projects/SHOP?tool=tasks&task=SHOP-52&at=waiting')
  })
  it('names one out of sight by neither key nor project', () => {
    const hidden = { name: 'Spring sale', date: null, releasedAt: null }
    expect(milestoneHref('/projects/WEB', hidden)).toBe('/projects/WEB?tool=roadmap')
    expect(whoseMilestone({ ours: false, milestone: hidden })).toBe("In a project you can't see")
  })
})
