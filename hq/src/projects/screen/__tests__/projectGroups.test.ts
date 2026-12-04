import { describe, it, expect } from 'vitest'
import { groupBySpace, groupHref, groupTitle, spaceOfProjects, type GroupSpace } from '../projectGroups'

const YOURS: GroupSpace = { id: 'me', key: 'person-u1', name: 'Dana', kind: 'PERSON' }
const FINANCE: GroupSpace = { id: 'fin', key: 'finance', name: 'Finance', kind: 'TEAM' }
const SHOP: GroupSpace = { id: 'shop', key: 'shop', name: 'Shop', kind: 'TEAM' }
const ADMIN: GroupSpace = { id: 'adm', key: 'admin', name: 'Admin', kind: 'TEAM' }

const p = (id: string, isMember: boolean, closedAt: string | null = null) => ({ id, isMember, closedAt })

describe('the Projects page by space (N22) @SC-2302', () => {
  const spaceOf = spaceOfProjects([
    { ...SHOP, projectIds: ['shop1', 'shop2', 'shopOld'] },
    { ...FINANCE, projectIds: ['finOpen'] },
    { ...YOURS, projectIds: ['talk'] },
    { ...ADMIN, projectIds: ['adm1'] },
  ])

  it('puts Your space first, then the spaces they work in, then those where they may only join, each by name', () => {
    const groups = groupBySpace([p('finOpen', false), p('shop1', true), p('adm1', true), p('talk', true)], spaceOf)
    expect(groups.map(g => groupTitle(g.space))).toEqual(['Your space', 'Admin', 'Shop', 'Finance'])
    expect(groups.map(g => g.yours)).toEqual([true, true, true, false])
  })

  it("keeps the person's own before those they may join, in the order given, and folds closed ones apart", () => {
    const [shop] = groupBySpace([p('shop2', false), p('shopOld', true, '2026-11-30'), p('shop1', true)], spaceOf)
    expect(shop!.mine.map(x => x.id)).toEqual(['shop1'])
    expect(shop!.joinable.map(x => x.id)).toEqual(['shop2'])
    expect(shop!.closed.map(x => x.id)).toEqual(['shopOld'])
  })

  it('names a project whose space is not known under Other projects, last', () => {
    const groups = groupBySpace([p('lost', true), p('talk', true)], spaceOf)
    expect(groups.map(g => groupTitle(g.space))).toEqual(['Your space', 'Other projects'])
    expect(groupHref(groups[1]!.space)).toBeNull()
  })

  it("links a group's heading to its space, and Your space to /space", () => {
    expect(groupHref(FINANCE)).toBe('/spaces/finance')
    expect(groupHref(YOURS)).toBe('/space')
  })
})
