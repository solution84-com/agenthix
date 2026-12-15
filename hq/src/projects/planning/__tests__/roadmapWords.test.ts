/** What a roadmap says in words, its addresses, and the projects it offers (roadmap.md RD1, RD3, RD5, RD7). */
import { describe, expect, it } from 'vitest'
import { milestoneHref } from '../components/links'
import { roadmapHref, roadmapModeOf } from '../paths'
import { inRoadmapOrder } from '../roadmapProjects'
import { noCardsWords, partWords, sectionKey, sectionMeta } from '../roadmapWords'
import { card, listed, section, unopened } from './roadmapFixtures'

describe('a section in words', () => {
  it('says its date and whose it is, and not whose on that project’s own roadmap', () => {
    expect(sectionMeta(section(1))).toBe('4 May 2031 · Bakery')
    expect(sectionMeta(section(1), 'p1')).toBe('4 May 2031')
    expect(sectionMeta(section(1), 'p2')).toBe('4 May 2031 · Bakery')
    expect(sectionMeta(section(1, { milestone: { date: null } }), 'p1')).toBe('No date')
    expect(sectionMeta(section(1, { milestone: { releasedAt: new Date('2031-04-02T12:00:00Z') } }), 'p1')).toBe('Released 2 Apr 2031')
  })
  it('names no project of one the person can’t open', () => expect(sectionMeta(unopened(1))).toBe('4 May 2031'))
  it('says when a count is only a part', () => {
    expect(partWords(section(1))).toBeUndefined()
    expect(partWords(unopened(1))).toBe('your part')
    expect(partWords({ whole: false }, 'p2')).toBe('our part')
  })
  it('tells nothing in it from nothing in sight', () => {
    expect(noCardsWords(section(1, { progress: { done: 0, total: 0 } }))).toBe('Nothing in it yet.')
    expect(noCardsWords(section(1, { unseen: 3 }))).toBe("Everything in it is in projects you can't see.")
  })
  it('keys one with no id by what is in it', () => expect(sectionKey(unopened(1, { cards: [card(4)] }))).toBe('by:t4'))
})

describe('addresses', () => {
  it('holds what is chosen', () => {
    expect(roadmapHref()).toBe('/roadmap')
    expect(roadmapHref({ projectKey: 'BAKE' })).toBe('/roadmap?project=BAKE')
    expect(roadmapHref({ projectKey: 'BAKE', mode: 'flow' })).toBe('/roadmap?project=BAKE&view=flow')
    expect(roadmapModeOf(new URLSearchParams('view=flow'))).toBe('flow')
    expect(roadmapModeOf(new URLSearchParams('view=other'))).toBe('cards')
    expect(milestoneHref('BAKE-12')).toBe('/milestones/BAKE-12')
  })
})

describe('the projects', () => {
  it('come as Your space, theirs, those only open to them, then closed ones', () => {
    const names = inRoadmapOrder([
      listed({ name: 'Old', closedAt: '2031-01-01' }), listed({ name: 'Open', isMember: false }), listed({ name: 'Vans' }), listed({ name: 'Bakery' }), listed({ name: 'Z', personalSpace: true }),
    ]).map(p => p.name)
    expect(names).toEqual(['Z', 'Bakery', 'Vans', 'Open', 'Old'])
  })
})
