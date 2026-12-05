/**
 * The list panels' pure part (places.md L11, L13; panel-slot.md T11): date groups in the browser's timezone, the order
 * held while a panel is open, a row's address as its page keeps it, and the current row. @SC-2368
 */
import { describe, expect, it } from 'vitest'
import type { ListPlaceItem } from '@agenthix/core'
import { byDate, dateGroupOf, holdOrder, isCurrent } from '../listPanelView'

// Local times: the groups are the browser's calendar days, whatever its timezone.
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString()
const NOW = new Date(2026, 11, 5, 9, 30)

const item = (id: string, openedAt: string | null, name = id): ListPlaceItem =>
  ({ id, name, href: `/x/${id}`, projectKey: 'AGX', projectName: 'Agenthix', openedAt })

describe('date groups (L13: Today, Yesterday, Previous 7 days, Earlier) @SC-2378', () => {
  it('splits at the browser’s midnight, not 24 hours back', () => {
    expect(dateGroupOf(at(2026, 12, 5, 0, 1), NOW)).toBe('Today')
    expect(dateGroupOf(at(2026, 12, 4, 23, 59), NOW)).toBe('Yesterday')
    expect(dateGroupOf(at(2026, 12, 4, 0, 0), NOW)).toBe('Yesterday')
    expect(dateGroupOf(at(2026, 12, 3, 23, 59), NOW)).toBe('Previous 7 days')
  })

  it('Previous 7 days is the seven days before yesterday; then Earlier', () => {
    expect(dateGroupOf(at(2026, 11, 28), NOW)).toBe('Previous 7 days')
    expect(dateGroupOf(at(2026, 11, 27), NOW)).toBe('Earlier')
    expect(dateGroupOf(at(2025, 1, 1), NOW)).toBe('Earlier')
  })

  it('a moment ahead of the clock is Today; none or an unreadable one is Earlier', () => {
    expect(dateGroupOf(at(2026, 12, 6), NOW)).toBe('Today')
    expect(dateGroupOf(null, NOW)).toBe('Earlier')
    expect(dateGroupOf('not a date', NOW)).toBe('Earlier')
  })

  it('groups in the order given, hiding groups with nothing in them', () => {
    const groups = byDate([item('a', at(2026, 12, 5)), item('b', at(2026, 12, 5, 8)), item('c', at(2026, 11, 1))], NOW)
    expect(groups.map((g) => [g.heading, g.items.map((i) => i.id)])).toEqual([['Today', ['a', 'b']], ['Earlier', ['c']]])
  })
})

describe('the order held while a panel is open (L13; R3) @SC-2379 @SC-2380', () => {
  const drawn = [item('a', at(2026, 12, 5, 9)), item('b', at(2026, 12, 4)), item('c', at(2026, 11, 1))]

  it('takes the fresh order as it is before anything is drawn', () => {
    const fresh = [drawn[2], drawn[0]]
    expect(holdOrder(null, fresh)).toBe(fresh)
  })

  it('a row opened again keeps its place and its date: nothing moves under the pointer', () => {
    const fresh = [item('c', at(2026, 12, 5, 9, 20)), item('a', at(2026, 12, 5, 9)), item('b', at(2026, 12, 4))]
    const held = holdOrder(drawn, fresh)
    expect(held.map((i) => i.id)).toEqual(['a', 'b', 'c'])
    expect(held[2].openedAt).toBe(drawn[2].openedAt)
  })

  it('a row the answer no longer holds (access lost, pinned, deleted) is gone at once', () => {
    expect(holdOrder(drawn, [drawn[0], drawn[2]]).map((i) => i.id)).toEqual(['a', 'c'])
    expect(holdOrder(drawn, [])).toEqual([])
  })

  it('a row the answer adds (unpinned, opened elsewhere) goes in by its date', () => {
    const fresh = [...drawn, item('new', at(2026, 12, 5, 9, 10)), item('old', at(2026, 11, 20))]
    expect(holdOrder(drawn, fresh).map((i) => i.id)).toEqual(['new', 'a', 'b', 'old', 'c'])
  })

  it('names and addresses are the fresh ones', () => {
    const renamed = { ...drawn[1], name: 'Renamed', href: '/x/b2' }
    const held = holdOrder(drawn, [drawn[0], renamed, drawn[2]])
    expect(held[1]).toMatchObject({ name: 'Renamed', href: '/x/b2' })
  })
})

describe('the current row', () => {
  it('the same path and every parameter the row names', () => {
    expect(isCurrent('/projects/AGX?tool=boards&board=b1', '/projects/AGX', '?tool=boards&board=b1&c=9')).toBe(true)
    expect(isCurrent('/projects/AGX?tool=boards&board=b1', '/projects/AGX', '?tool=boards&board=b2')).toBe(false)
    expect(isCurrent('/tasks/AGX-1', '/tasks/AGX-2', '')).toBe(false)
  })

  it('exactly, for Your tasks’ filters: All is not marked on Done', () => {
    expect(isCurrent('/tasks', '/tasks', '?view=done', true)).toBe(false)
    expect(isCurrent('/tasks', '/tasks', '', true)).toBe(true)
  })
})

describe('the pages the list places own (L13a) @SC-2366', () => {
  it('only their landing pages: a task, a board or a routine opened under a project keeps the panel chosen', async () => {
    const { placeOfPage } = await import('../slotPlaces')
    expect(['/boards', '/tasks', '/artefacts', '/workspaces', '/routines', '/workrooms'].map((p) => placeOfPage(p, null)))
      .toEqual(['boards', 'tasks', 'artefacts', 'workspaces', 'routines', 'workrooms'])
    expect(placeOfPage('/tasks/AGX-1', null)).toBeNull()
    expect(placeOfPage('/routines/r1', null)).toBeNull()
    expect(placeOfPage('/workspaces/w1', null)).toBeNull()
    expect(placeOfPage('/projects/AGX', null)).toBe('projects')
  })
})
