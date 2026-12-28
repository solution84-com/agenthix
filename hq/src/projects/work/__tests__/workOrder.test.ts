import { describe, expect, it } from 'vitest'
import { inNowOrder, nextGroupOf, sundayOf } from '../workOrder'
import type { WorkRow } from '../workTypes'

const row = (id: string, more: Partial<WorkRow> = {}): WorkRow => ({
  id, key: `P-${id}`, title: id, project: { id: 'p', key: 'P', name: 'P' }, parentId: null, state: 'IN_PROGRESS', due: null, lateDays: 0, atRisk: null,
  owner: { you: true, userId: 'u', name: 'Avery', avatarUrl: null }, agent: null, connected: null, doing: null, lastHeard: null, mine: true, whose: 'Sam', waitsFor: null, subtasks: null, quietDays: null, notInSprint: false, beneath: [], ...more,
})
const ids = (rows: readonly WorkRow[]): unknown => rows.map(r => (r.beneath.length > 0 ? [r.id, ids(r.beneath)] : r.id))

describe('Now (H9, H10) @SC-2654', () => {
  it('has what waits for the reader first, then failed, running, waiting and the rest, and what was done today last', () => {
    const rows = [
      row('done', { state: 'DONE' }), row('rest'), row('others', { waitsFor: { you: false, others: ['Sam'] } }), row('running', { doing: 'running' }),
      row('theirs', { doing: 'needsYou', mine: false }), row('failed', { doing: 'failed' }), row('asks', { doing: 'needsYou' }), row('you', { waitsFor: { you: true, others: [] } }),
    ]
    expect(ids(inNowOrder(rows))).toEqual(['asks', 'you', 'failed', 'running', 'others', 'theirs', 'rest', 'done'])
  })
  it('puts the nearest date first among equals, then the key', () => {
    expect(ids(inNowOrder([row('10'), row('2'), row('3', { due: '2027-01-02' })]))).toEqual(['3', '2', '10'])
  })
  it('lists a task beneath the topmost one it is part of, which stands where the most pressing of them would', () => {
    const rows = [row('a', { doing: 'running' }), row('epic'), row('part', { parentId: 'epic' }), row('deep', { parentId: 'part', doing: 'failed' }), row('done', { parentId: 'epic', state: 'DONE' })]
    expect(ids(inNowOrder(rows))).toEqual([['epic', ['deep', 'part']], 'a', 'done'])
  })
  it('loses no task in a circle written by hand', () => {
    const shown = JSON.stringify(ids(inNowOrder([row('a', { parentId: 'b' }), row('b', { parentId: 'a' })])))
    expect(shown).toContain('a')
    expect(shown).toContain('b')
  })
})

describe('Next (H12) @SC-2654', () => {
  it('counts a late one as today’s, and ends the week on Sunday', () => {
    const today = '2027-01-06' // a Wednesday
    expect(sundayOf(today)).toBe('2027-01-10')
    expect(sundayOf('2027-01-10')).toBe('2027-01-10')
    expect(['2027-01-01', today, '2027-01-07', '2027-01-10', '2027-01-11', null].map(d => nextGroupOf(d, today))).toEqual(['today', 'today', 'tomorrow', 'week', 'later', 'none'])
  })
})
