/** Plan Sprint's rules (spec N1, D14): filters, Group by parent, and where a drop or a step lands in the one order. */
import { describe, expect, it } from 'vitest'
import { dropSlotText, filterRows, groupByParent, moved, NO_FILTER, parentKeyOf, parentsIn, placeAt, stepIndex, wholeIndex, type PlanRow } from '../planRules'

const row = (id: string, over: Partial<PlanRow> = {}): PlanRow => ({
  id, key: `WEB-${id}`, title: `Task ${id}`, state: 'BACKLOG', parent: null, type: { id: 'task', name: 'Task' }, ...over,
})
const ids = (rows: { id: string }[]) => rows.map(r => r.id)

describe('the left list', () => {
  const LAUNCH = { id: 'e1', key: 'WEB-8', name: 'Launch pages', date: null }
  // In a project the reader can't open: named, with no id.
  const UNSEEN = { name: 'Spring sale', date: null }
  const rows = [row('1', { title: 'Fix the 404 page', type: { id: 'bug', name: 'Bug' } }), row('2', { parent: LAUNCH }), row('3', { parent: UNSEEN })]

  it('searches title and key, and filters by type and parent', () => {
    expect(ids(filterRows(rows, { ...NO_FILTER, search: '404' }))).toEqual(['1'])
    expect(ids(filterRows(rows, { ...NO_FILTER, search: 'web-3' }))).toEqual(['3'])
    expect(ids(filterRows(rows, { ...NO_FILTER, typeId: 'bug' }))).toEqual(['1'])
    expect(ids(filterRows(rows, { ...NO_FILTER, parent: 'e1' }))).toEqual(['2'])
    expect(ids(filterRows(rows, { ...NO_FILTER, parent: parentKeyOf(UNSEEN) }))).toEqual(['3'])
  })

  it('groups under the parents by name, then the rows with none', () => {
    expect(parentsIn(rows)).toEqual([{ key: 'e1', name: 'Launch pages' }, { key: 'name:Spring sale', name: 'Spring sale' }])
    expect(groupByParent(rows).map(g => [g.parent, ids(g.rows)])).toEqual([['Launch pages', ['2']], ['Spring sale', ['3']], [null, ['1']]])
  })
})

describe('where a row lands @SC-1796', () => {
  const sprint = [row('a'), row('b'), row('c')]

  it('goes after the row above, or before the first at the top', () => {
    expect(placeAt(sprint, 'x', 0)).toEqual({ beforeTaskId: 'a' })
    expect(placeAt(sprint, 'x', 2)).toEqual({ afterTaskId: 'b' })
    expect(placeAt(sprint, 'x', 3)).toEqual({ afterTaskId: 'c' })
    expect(placeAt([], 'x', 0)).toEqual({})
  })

  it('counts a drop among the rows shown as a place in the whole list, without the dragged row', () => {
    const whole = [row('a'), row('h'), row('b'), row('c')]
    const shown = [row('a'), row('b'), row('c')]
    expect(wholeIndex(whole, shown, 'c', 1)).toBe(1)
    expect(wholeIndex(whole, shown, 'x', 2)).toBe(3)
    expect(wholeIndex(whole, shown, 'a', 0)).toBe(1)
    expect(wholeIndex(whole, [], 'x', 0)).toBe(4)
  })

  it('steps a row past the one shown above or below, and not past the ends', () => {
    const whole = [row('a'), row('h'), row('b'), row('c')]
    const shown = [row('a'), row('b'), row('c')]
    const down = stepIndex(whole, shown, 'a', 1)!
    expect(ids(moved(whole, row('a'), down))).toEqual(['h', 'b', 'a', 'c'])
    const up = stepIndex(whole, shown, 'c', -1)!
    expect(ids(moved(whole, row('c'), up))).toEqual(['a', 'h', 'c', 'b'])
    expect(stepIndex(whole, shown, 'a', -1)).toBeNull()
    expect(stepIndex(whole, shown, 'c', 1)).toBeNull()
  })

  it('says a Backlog task dropped in moves to To do (N1)', () => {
    expect(dropSlotText(2, 'BACKLOG')).toBe('Drops here, 3rd · moves to To do')
    expect(dropSlotText(0, 'TODO')).toBe('Drops here, 1st')
    expect(dropSlotText(10, 'TODO')).toBe('Drops here, 11th')
  })
})
