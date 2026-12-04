/** A space's menu is the sections the server's view sends, each at its address (N4, N5); Your space stays `/space`. */
import { describe, it, expect } from 'vitest'
import { spaceAddressOf, spaceHref, spaceNavOf, type SpaceNavView } from '../spaceNav'

const finance = (sections: string[]): SpaceNavView => ({ id: 's1', key: 'finance', name: 'Finance', kind: 'TEAM', sections })
const yours = (sections: string[]): SpaceNavView => ({ id: 's0', key: 'person-u1', name: 'Dana', kind: 'PERSON', sections })
const menu = (view: SpaceNavView) => spaceNavOf(view, 'overview').sections.map((s) => `${s.label} ${s.href}`)

describe('a space menu, from the view the server sends (N5) @SC-2299', () => {
  it('a member of a team space: Overview, Projects, People, Settings', () => {
    expect(menu(finance(['overview', 'projects', 'people', 'settings']))).toEqual([
      'Overview /spaces/finance', 'Projects /spaces/finance/projects', 'People /spaces/finance/people', 'Settings /spaces/finance/settings',
    ])
  })

  it('someone in it through a project: Overview, Projects', () => {
    expect(menu(finance(['overview', 'projects']))).toEqual(['Overview /spaces/finance', 'Projects /spaces/finance/projects'])
  })

  it('someone in neither: Overview, its landing page', () => {
    expect(menu(finance(['overview']))).toEqual(['Overview /spaces/finance'])
  })

  it('an org admin outside it: Overview, Projects, Settings', () => {
    expect(menu(finance(['overview', 'projects', 'settings']))).toEqual([
      'Overview /spaces/finance', 'Projects /spaces/finance/projects', 'Settings /spaces/finance/settings',
    ])
  })

  it('Your space: Overview, Projects, Settings at /space, named Your space and never by its key', () => {
    const nav = spaceNavOf(yours(['overview', 'projects', 'settings']), 'projects')
    expect(nav).toMatchObject({ kind: 'spaceGroup', id: 's0', name: 'Your space', homePath: '/space', current: 'projects' })
    expect(menu(yours(['overview', 'projects', 'settings']))).toEqual(['Overview /space', 'Projects /space/projects', 'Settings /space?tool=settings'])
    expect(JSON.stringify(nav)).not.toContain('person-u1')
  })

  it('draws only what is sent, in its order, and leaves out a section it has no name for', () => {
    expect(menu(finance(['projects', 'overview', 'services']))).toEqual(['Projects /spaces/finance/projects', 'Overview /spaces/finance'])
  })
})

describe('a space’s address @SC-2302', () => {
  it('reads the space and section from `/spaces/<key>/<section>` and `/space/<section>`', () => {
    expect(spaceAddressOf('/spaces/finance')).toEqual({ key: 'finance', section: 'overview' })
    expect(spaceAddressOf('/spaces/finance/people')).toEqual({ key: 'finance', section: 'people' })
    expect(spaceAddressOf('/space/settings')).toEqual({ key: null, section: 'settings' })
  })

  it('is none on All spaces, on `/space` itself (today’s Personal place draws its own menu) and elsewhere', () => {
    expect(spaceAddressOf('/spaces')).toBeNull()
    expect(spaceAddressOf('/space')).toBeNull()
    expect(spaceAddressOf('/projects/FIN')).toBeNull()
    expect(spaceAddressOf('/spaces/finance/projects/extra')).toBeNull()
  })

  it('a person space is always `/space`, whatever its key', () => {
    expect(spaceHref({ kind: 'PERSON', key: 'person-u1' }, 'projects')).toBe('/space/projects')
    expect(spaceHref({ kind: 'TEAM', key: 'finance' })).toBe('/spaces/finance')
  })
})
