/** Where the roadmap's views are, and where a project's own Timeline was (roadmap.md RD19). */
import { describe, expect, it } from 'vitest'
import { fromDayOf, oldTimelineAddress, roadmapHref, roadmapModeOf, scaleOf, withDates, withView } from '../paths'

const of = (q: string) => new URLSearchParams(q)

describe('a timeline in the address @SC-2474', () => {
  it('is its view, its scale and the day at its left edge; anything else opens as the roadmap does', () => {
    expect([roadmapModeOf(of('view=timeline')), scaleOf(of('scale=quarter')), fromDayOf(of('day=2027-03-01'))]).toEqual(['timeline', 'quarter', '2027-03-01'])
    expect([roadmapModeOf(of('view=nonsense')), scaleOf(of('scale=nonsense')), fromDayOf(of('day=2027-13-45'))]).toEqual(['cards', 'month', undefined])
    expect(withDates(withView(of('from=BAKE'), { mode: 'timeline' }), { day: '2027-03-01' }).toString()).toBe('from=BAKE&view=timeline&day=2027-03-01')
    expect(withDates(of('view=timeline&day=2027-03-01'), { scale: 'week' }).toString()).toBe('view=timeline&scale=week')
    expect(roadmapHref({ projectKey: 'BAKE', mode: 'timeline' })).toBe('/roadmap?project=BAKE&view=timeline')
  })
})

describe('the address of a project’s own Timeline @SC-570', () => {
  it('opens its roadmap there, or the task that was open in it, or its session', () => {
    expect(oldTimelineAddress('?tool=timeline')).toBe('?tool=roadmap&view=timeline')
    expect(oldTimelineAddress('?tool=timeline&ttask=WEB-27')).toBe('/tasks/WEB-27')
    expect(oldTimelineAddress('?tool=timeline&ttask=WEB-27&tview=session')).toBe('/tasks/WEB-27/session')
    for (const other of ['', '?tool=roadmap', '?tool=tasks&ttask=WEB-27']) expect(oldTimelineAddress(other)).toBeNull()
  })
})

describe('the roadmap by product in the address @SC-2515 @SC-2516', () => {
  it('keeps the chosen products and Group by product, and leaves out what HQ does not read', async () => {
    const { filtersOf, groupByOf, withFilters } = await import('../paths')
    const at = withView(withFilters(of('from=BAKE'), { from: ['BAKE'], productIds: ['p-checkout', 'p-shop'] }), { groupBy: 'product' })
    expect(at.toString()).toBe('from=BAKE&product=p-checkout&product=p-shop&group=product')
    expect([filtersOf(at), groupByOf(at)]).toEqual([{ from: ['BAKE'], productIds: ['p-checkout', 'p-shop'] }, 'product'])
    expect(filtersOf(of('product=not%20an%20id')).productIds).toBeUndefined()
    expect(withView(at, { groupBy: 'project' }).get('group')).toBeNull()
  })
})
