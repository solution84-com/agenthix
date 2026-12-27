/** An event's words: who did what, its dates, its day in the reader's time, and what may be written. */
import { describe, expect, it } from 'vitest'
import { parseEvent, REASON_MAX } from '../eventArgs'
import { byDay, datesOf, dayHeading, replacedWords, whoDid } from '../eventWords'
import type { EventView } from '../store'

const event = (over: Partial<EventView>): EventView => ({
  id: 'e', kind: 'DECISION', at: '2026-12-23T07:41:00Z', title: 'Macs first', reason: null, link: null, by: 'Avery', decidedBy: null, bySelf: false,
  people: [], agents: [], from: null, to: null, tookOver: false, open: null, replaces: null, replacedBy: null, blanked: null, correctable: true, ...over,
})
const said = (over: Partial<EventView>) => { const { who, did } = whoDid(event(over)); return `${who} ${did}` }

describe('who did it @SC-2665', () => {
  it('names who decided apart from who recorded it', () => {
    expect(said({})).toBe('Avery decided')
    expect(said({ decidedBy: 'Avery', by: 'Claude Code' })).toBe('Avery decided, recorded by Claude Code')
    expect(said({ decidedBy: 'Avery', by: 'You' })).toBe('Avery decided, recorded by you')
    expect(said({ by: 'Claude Code, for Avery' })).toBe('Claude Code, for Avery decided')
  })

  it('says who joined, was added, left, was removed and leads', () => {
    expect(said({ kind: 'PEOPLE_ADDED', people: ['Sam', 'Kim', 'You'] })).toBe('Avery added Sam, Kim and you')
    expect(said({ kind: 'PEOPLE_ADDED', people: ['Avery'], bySelf: true })).toBe('Avery joined the project')
    expect(said({ kind: 'PEOPLE_ADDED', people: ['Avery'], bySelf: true, tookOver: true })).toBe('Avery took over the project, as an organisation admin')
    expect(said({ kind: 'PEOPLE_REMOVED', people: ['Avery'], bySelf: true })).toBe('Avery left the project')
    expect(said({ kind: 'AGENTS_REMOVED', agents: ['Quill'] })).toBe('Avery removed Quill')
    expect(said({ kind: 'LEAD_CHANGED', people: ['Sam'] })).toBe('Avery made Sam the lead')
    expect(said({ kind: 'LEAD_CHANGED', people: ['Avery'], bySelf: true })).toBe('Avery became the lead')
    expect(said({ kind: 'LEAD_CHANGED' })).toBe('Avery left the project without a lead')
  })
})

describe('its dates and days @SC-2665', () => {
  const now = new Date('2026-12-23T12:00:00')
  it('say where a milestone moved from and to, with a year only when it is another', () => {
    const moved = (from: string | null, to: string | null) => datesOf({ kind: 'MILESTONE_MOVED', from, to }, now)
    expect(moved('2026-12-14', '2027-01-22')).toBe('From 14 Dec to 22 Jan 2027')
    expect(moved(null, '2026-12-14')).toBe('To 14 Dec. It had no date')
    expect(moved('2026-12-14', null)).toBe('It has no date now. It was 14 Dec')
    expect(datesOf({ kind: 'SPRINT_STARTED', from: '2026-12-01', to: '2026-12-14' }, now)).toBe('1 Dec to 14 Dec')
    expect(datesOf({ kind: 'MILESTONE_CREATED', from: null, to: null }, now)).toBeNull()
  })

  it("groups by the reader's own day, and names today", () => {
    const at = (d: string) => new Date(d).toISOString()
    const days = byDay([event({ id: 'a', at: at('2026-12-23T00:10:00') }), event({ id: 'b', at: at('2026-12-22T23:50:00') }), event({ id: 'c', at: at('2026-12-22T08:00:00') })])
    expect(days.map(d => d.events.map(e => e.id))).toEqual([['a'], ['b', 'c']])
    expect(dayHeading(at('2026-12-23T00:10:00'), now)).toBe('Today, Wed 23 Dec')
    expect(dayHeading(at('2025-12-23T00:10:00'), now)).toBe('Tue 23 Dec 2025')
  })

  it('says what replaced it, with the day when that is another', () => {
    const at = (d: string) => new Date(d).toISOString()
    const by = (d: string, kind: EventView['kind'] = 'DECISION') => replacedWords({ at: at('2026-12-22T18:14:00'), replacedBy: { id: 'n', at: at(d), kind } }, now)
    expect(by('2026-12-22T18:41:00')).toBe('Replaced by a decision at 18:41')
    expect(by('2026-12-23T09:05:00', 'INCIDENT')).toBe('Replaced by an incident on Wed 23 Dec, 09:05')
  })
})

describe('what may be written @SC-2665', () => {
  const given = { kind: 'DECISION', title: ' Macs first ', reason: 'Most of us use one', link: '' }
  it('is trimmed, and a decision needs its reason where a release does not', () => {
    expect(parseEvent(given)).toEqual({ kind: 'DECISION', title: 'Macs first', reason: 'Most of us use one', link: null })
    expect(parseEvent({ ...given, reason: ' ' })).toEqual({ refusal: 'Say why it was decided', field: 'reason' })
    expect(parseEvent({ kind: 'RELEASE', title: '0.3' })).toMatchObject({ kind: 'RELEASE', reason: null })
  })
  it.each([
    [{ kind: 'MILESTONE_MOVED' }], [{ kind: undefined }], [{ title: ' ' }], [{ title: 'x'.repeat(301) }], [{ reason: 'x'.repeat(REASON_MAX + 1) }],
    [{ link: 'javascript:alert(1)' }], [{ link: 'notes' }],
  ])('refuses %j', over => { expect(parseEvent({ ...given, ...over })).toHaveProperty('refusal') })
})
