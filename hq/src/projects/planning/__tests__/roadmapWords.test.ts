/** What a roadmap says in words, its addresses, and the projects it offers (roadmap.md RD1, RD3, RD5, RD7). */
import { describe, expect, it } from 'vitest'
import { milestoneHref } from '../components/links'
import { filtersOf, groupByOf, roadmapHref, roadmapModeOf, withFilters, withView } from '../paths'
import { inRoadmapOrder } from '../roadmapProjects'
import { fromWords, hiddenWords, holdsUpWords, noLinksWords, nothingWords, sectionMeta, splitWords, ungroupedWords, unseenTasksWords } from '../roadmapWords'
import type { RoadmapSection } from '../roadmapTypes'
import { listed, section, unopened } from './roadmapFixtures'

describe('a section in words @SC-2436', () => {
  const meta = (s: RoadmapSection, saysProject = false) => sectionMeta(s.milestone, saysProject)
  it('says its key and date, and whose it is where nothing above does', () => {
    expect(meta(section(1), true)).toBe('BAKE-101 · 4 May 2031 · Bakery')
    expect(meta(section(1))).toBe('BAKE-101 · 4 May 2031')
    expect(meta(section(1, { milestone: { date: null } }))).toBe('BAKE-101 · No date')
    expect(meta(section(1, { milestone: { released: true, releasedAt: new Date('2031-04-02T12:00:00Z') } }))).toBe('BAKE-101 · Released 2 Apr 2031')
  })
  it('says Another project for one the person can’t open, and not the day it was released', () => {
    expect(meta(unopened(1), true)).toBe('Another project · 4 May 2031')
    expect(meta(unopened(1, { milestone: { released: true } }), true)).toBe('Another project · Released')
  })
  it('splits the total where one project is looked at, with none for a side that has no tasks', () => {
    expect(splitWords(section(1))).toBeUndefined()
    expect(splitWords({ split: { here: { done: 1, total: 11 }, others: { done: 5, total: 12 } } })).toBe('this project 1 of 11, others 5 of 12')
    expect(splitWords({ split: { here: null, others: { done: 0, total: 2 } } })).toBe('this project none, others 0 of 2')
  })
  it('tells nothing in it from nothing in sight', () => {
    expect(nothingWords(section(1, { total: { done: 0, total: 0, atRisk: 0 } }))).toBe('Nothing in it yet.')
    expect(nothingWords(section(1))).toBeUndefined()
    expect(nothingWords(section(1, { unseen: 3 }))).toBe("Everything in it is in projects you can't see.")
  })
  it('counts the tasks out of sight and the cards hidden', () => {
    expect([unseenTasksWords(2), unseenTasksWords(1), hiddenWords(2), hiddenWords(1)]).toEqual(["2 tasks you can't see", "1 task you can't see", '2 cards hidden by the filters', '1 card hidden by the filters'])
  })
  it('says what has no links, and what is ungrouped, by how many', () => {
    expect([noLinksWords(4), ungroupedWords(5)]).toEqual(['4 with no links', '5 in no epic or initiative'])
  })
  it('says where a dashed card is from, and nothing of what is on this milestone @SC-2482', () => {
    const said = (['another', 'operational', 'none', 'here', 'hidden'] as const).map(where => fromWords({ where, milestone: where === 'none' || where === 'operational' ? null : 'Vans ready' }))
    expect(said).toEqual(['From another milestone: Vans ready', 'Operational', 'On no milestone', undefined, undefined])
  })
  it('says what a card holds up, by name where it is one and in sight', () => {
    const away = (over = {}) => ({ id: 'x', key: 'VANS-9', title: 'New round', milestone: 'Vans ready', ...over })
    expect(holdsUpWords({ holdsUp: [], holdsUpUnseen: 0 })).toBeUndefined()
    expect(holdsUpWords({ holdsUp: [away()], holdsUpUnseen: 0 })).toBe('Holds up New round · Vans ready')
    expect(holdsUpWords({ holdsUp: [], holdsUpUnseen: 2 })).toBe("Holds up 2 in projects you can't see")
    expect(holdsUpWords({ holdsUp: [away(), away({ id: 'y', milestone: null })], holdsUpUnseen: 1 })).toBe("Holds up 2 elsewhere, and 1 in a project you can't see")
  })
})

describe('addresses @SC-2436', () => {
  it('holds what is chosen', () => {
    expect(roadmapHref()).toBe('/roadmap')
    expect(roadmapHref({ projectKey: 'BAKE' })).toBe('/roadmap?project=BAKE')
    expect(roadmapHref({ projectKey: 'BAKE', mode: 'flow' })).toBe('/roadmap?project=BAKE&view=flow')
    expect(roadmapModeOf(new URLSearchParams('view=flow'))).toBe('flow')
    expect(roadmapModeOf(new URLSearchParams('view=other'))).toBe('cards')
    expect(milestoneHref('BAKE-12')).toBe('/milestones/BAKE-12')
  })
  it('holds the filters, and the same in Cards and Flow', () => {
    const all = { from: ['BAKE', 'space:shops', 'yours', 'unseen'], noMilestone: false as const, statuses: ['IN_PROGRESS:With, legal', 'TODO:To do'], agentIds: ['a1', 'a2'], priorities: ['HIGH', 'LOW'] as ('HIGH' | 'LOW')[], attention: ['risk', 'blocked'] as ('risk' | 'blocked')[] }
    const params = withView(withFilters(new URLSearchParams('tool=roadmap'), all), { mode: 'flow', groupBy: 'date' })
    expect(filtersOf(new URLSearchParams(params.toString()))).toEqual(all)
    expect([params.get('tool'), roadmapModeOf(params), groupByOf(params)]).toEqual(['roadmap', 'flow', 'date'])
    expect(withView(withFilters(params, {}), { mode: 'cards', groupBy: 'project' }).toString()).toBe('tool=roadmap')
    // Nothing chosen in one is no filter.
    expect(filtersOf(withFilters(new URLSearchParams(), { from: [], statuses: [] }))).toEqual({})
  })
  it('leaves out of a typed address what hq would refuse', () => {
    expect(filtersOf(new URLSearchParams('status=nope&priority=URGENT&priority=LOW&agent=no%20such;&needs=late&from=BAKE&from=x y&from=space:No&from=BAKE&nomilestone=yes'))).toEqual({ from: ['BAKE'], priorities: ['LOW'] })
    const many = new URLSearchParams(Array.from({ length: 150 }, (_, n) => ['agent', `a${n}`]))
    expect(filtersOf(many).agentIds).toHaveLength(100)
  })
})

describe('the projects @SC-2436', () => {
  it('come as Your space, theirs, those only open to them, then closed ones', () => {
    const names = inRoadmapOrder([
      listed({ name: 'Old', closedAt: '2031-01-01' }), listed({ name: 'Open', isMember: false }), listed({ name: 'Vans' }), listed({ name: 'Bakery' }), listed({ name: 'Z', personalSpace: true }),
    ]).map(p => p.name)
    expect(names).toEqual(['Z', 'Bakery', 'Vans', 'Open', 'Old'])
  })
})
