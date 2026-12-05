// @vitest-environment jsdom
/** The switcher's groups and search (N6, N7), the spaces opened for Recent, and where the rail's Spaces opens (N3). */
import { describe, it, expect, beforeEach } from 'vitest'
import { findSpaces, lastSpaceHref, readLastSpace, rememberLastSpace, switcherGroups, type SpaceChoice } from '../spaceChoices'

const space = (over: Partial<SpaceChoice> & { name: string }): SpaceChoice => ({
  id: over.name.toLowerCase(), key: over.name.toLowerCase(), kind: 'TEAM', myRole: null, ...over,
})
const own = space({ name: 'Dana', kind: 'PERSON', myRole: null, myProjectCount: 2 })
const shop = space({ name: 'Shop', myRole: 'MEMBER', myProjectCount: 0 })
const finance = space({ name: 'Finance', myRole: null, myProjectCount: 1 })
const leadership = space({ name: 'Leadership' })
const art = space({ name: 'Art', myRole: null, myProjectCount: 0 })
const names = (rows: SpaceChoice[]) => rows.map((s) => s.name)

describe('the switcher’s groups (N6) @SC-2301', () => {
  const general = space({ name: 'General', myRole: 'MEMBER' })
  const all = [own, shop, finance, leadership, art, general]

  it('Pinned is Your space first, then the spaces pinned in their pins’ order; Recent the last opened, most recent first', () => {
    const { pinned, recent } = switcherGroups(all, ['finance'], ['finance', 'leadership', 'shop', 'general'])
    expect(names(pinned)).toEqual(['Dana', 'Finance'])
    expect(names(recent)).toEqual(['Leadership', 'Shop', 'General'])
  })

  it('never lists a pinned space in Recent: pinning takes it out, unpinning puts it back if among the last opened', () => {
    const opened = ['finance', 'leadership', 'shop', 'general']
    expect(names(switcherGroups(all, ['finance', 'leadership'], opened).recent)).toEqual(['Shop', 'General'])
    expect(names(switcherGroups(all, ['finance'], opened).recent)).toEqual(['Leadership', 'Shop', 'General'])
  })

  it('keeps pins in the order they were made, unlimited, and Your space first whatever the pins hold', () => {
    const { pinned } = switcherGroups(all, ['shop', 'art', 'leadership', 'general', 'finance', 'dana'], [])
    expect(names(pinned)).toEqual(['Dana', 'Shop', 'Art', 'Leadership', 'General', 'Finance'])
  })

  it('shows at most three in Recent', () => {
    expect(names(switcherGroups(all, [], ['art', 'shop', 'finance', 'leadership', 'general']).recent)).toEqual(['Art', 'Shop', 'Finance'])
  })

  it('a person who has pinned and opened nothing has Your space, then Your spaces: the ones they are in, A–Z (S9)', () => {
    expect(switcherGroups(all, [], [])).toEqual({ pinned: [own], recent: [], yours: [finance, general, shop] })
  })

  it('Your spaces is left out once a space is pinned or opened', () => {
    expect(switcherGroups(all, ['shop'], []).yours).toEqual([])
    expect(switcherGroups(all, [], ['art']).yours).toEqual([])
  })

  it('leaves out a pin or a space opened that the server no longer lists, and never Your space in Recent', () => {
    const { pinned, recent } = switcherGroups([own, shop], ['gone', 'shop'], ['dana', 'gone', 'shop'])
    expect(names(pinned)).toEqual(['Dana', 'Shop'])
    expect(recent).toEqual([])
  })
})

describe('the switcher’s search (N6) @SC-2301', () => {
  it('searches every space the person can see, pinned, recent or neither, in one list A–Z by the name shown', () => {
    expect(names(findSpaces([own, shop, leadership, finance, art], 'a'))).toEqual(['Art', 'Finance', 'Leadership', 'Dana'])
    expect(names(findSpaces([own, shop, leadership], 'sho'))).toEqual(['Shop'])
  })

  it('finds Your space by that name, never by its person’s', () => {
    expect(names(findSpaces([own, shop], 'your'))).toEqual(['Dana'])
    expect(findSpaces([own, shop], 'dana')).toEqual([])
  })
})

describe('Recent is HQ’s record, not the browser’s @SC-2301', () => {
  beforeEach(() => localStorage.clear())

  it('opening a space keeps only the space last opened; nothing about Recent is written to the browser', () => {
    rememberLastSpace({ id: 'shop', key: 'shop', kind: 'TEAM' })
    rememberLastSpace('yours')
    expect(localStorage.getItem('recentSpaces')).toBeNull()
    expect(readLastSpace()).toEqual({ id: '', href: '/space' })
  })

  it('waits with Your spaces until HQ’s record is read (null), then falls back as for a person who opened nothing', () => {
    const mine = [own, space({ name: 'General', myRole: 'MEMBER' })]
    expect(switcherGroups(mine, [], null).yours).toEqual([])
    expect(names(switcherGroups(mine, [], []).yours)).toEqual(['General'])
  })
})

describe('the space last opened @SC-2301', () => {
  beforeEach(() => localStorage.clear())

  it('before any space is opened, Spaces opens Your space', () => {
    expect(readLastSpace()).toBeNull()
    expect(lastSpaceHref(readLastSpace(), [own, shop])).toBe('/space')
  })

  it('opens the space last opened, at its Overview, following a changed key by its id', () => {
    rememberLastSpace({ id: 'shop', key: 'shop', kind: 'TEAM' })
    expect(readLastSpace()).toEqual({ id: 'shop', href: '/spaces/shop' })
    expect(lastSpaceHref(readLastSpace(), [own, { ...shop, key: 'store' }])).toBe('/spaces/store')
  })

  it('opens Your space when the server no longer lists that space to the person', () => {
    rememberLastSpace({ id: 'shop', key: 'shop', kind: 'TEAM' })
    expect(lastSpaceHref(readLastSpace(), [own, leadership])).toBe('/space')
  })

  it('keeps Your space by its address alone', () => {
    rememberLastSpace('yours')
    expect(readLastSpace()).toEqual({ id: '', href: '/space' })
    rememberLastSpace({ id: 'own', key: 'person-u1', kind: 'PERSON' })
    expect(readLastSpace()).toEqual({ id: '', href: '/space' })
  })
})
