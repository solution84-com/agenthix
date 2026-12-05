// @vitest-environment jsdom
/** Inside a project, its space leads the breadcrumb (N18) and is Find a project's first row (N19). */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'

const reads = vi.hoisted(() => ({ spaces: undefined as unknown }))
vi.mock('wasp/client/operations', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getProjects: 'getProjects', getPins: 'getPins', getPanelList: 'getPanelList', getProjectSpaces: 'getProjectSpaces', useAction: () => vi.fn(),
  useQuery: (q: string) => ({
    data: q === 'getProjectSpaces' ? reads.spaces
      : q === 'getProjects' ? [{ id: 'p1', key: 'FINOPS', name: 'Finance operations', isMember: true }, { id: 'p2', key: 'TALK', name: 'Conference talk', isMember: true }]
      : q === 'getPanelList' ? { pinned: [], recent: [], nextCursor: null, unanswered: [] }
      : [],
    error: null, refetch: vi.fn(),
  }),
}))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({ ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()), PlaceAvatar: () => null }))

import { ScreenBar } from '../../../layouts/ScreenBar'
import { FindProjectList } from '../FindProject'
import { drillCrumbs } from '../../../../places/placeNav'
import type { PlaceNav } from '../../../layouts/placeNavTypes'

const SPACES = [
  { id: 's1', key: 'finance', name: 'Finance', kind: 'TEAM', projectIds: ['p1'] },
  { id: 's0', key: 'person-u1', name: 'Dana', kind: 'PERSON', projectIds: ['p2'] },
]
const project = (id: string, key: string, name: string): PlaceNav => ({
  kind: 'project', id, name, homePath: `/projects/${key}`, avatarUrl: null, current: 'tasks',
  sections: [
    { id: 'overview', label: 'Overview', href: `/projects/${key}`, group: null },
    { id: 'tasks', label: 'Tasks', href: `/projects/${key}?tool=tasks`, group: 'Work' },
  ],
})
const finops = project('p1', 'FINOPS', 'Finance operations')

function Where() {
  const { pathname } = useLocation()
  return <output data-testid="where">{pathname}</output>
}

const showBar = (nav: PlaceNav) => render(
  <MemoryRouter>
    <ScreenBar
      breadcrumbs={drillCrumbs([{ label: 'Projects', href: '/projects' }, { label: nav.name, href: nav.homePath }], nav, { label: 'FINOPS-41', sectionHref: `${nav.homePath}?tool=tasks` })}
      placeNav={nav}
    />
    <Where />
  </MemoryRouter>,
)
const crumbs = () => within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getAllByText(/./).map((n) => n.textContent).filter((t) => t !== '/')

beforeEach(() => { reads.spaces = SPACES })
afterEach(cleanup)

describe('the breadcrumb starts with the project’s space (N18) @SC-2302', () => {
  it('reads Finance / Finance operations / Tasks / FINOPS-41 with nothing before the space, which opens its Overview', () => {
    showBar(finops)
    expect(crumbs()).toEqual(['Finance', 'Finance operations', 'Tasks', 'FINOPS-41'])
    fireEvent.click(screen.getByRole('link', { name: 'Finance' }))
    expect(screen.getByTestId('where').textContent).toBe('/spaces/finance')
  })

  it('a personal project reads Your space, opening `/space`', () => {
    showBar(project('p2', 'TALK', 'Conference talk'))
    expect(crumbs().slice(0, 2)).toEqual(['Your space', 'Conference talk'])
    expect(screen.getByRole('link', { name: 'Your space' }).getAttribute('href')).toBe('/space')
  })

  it('keeps Projects while the space is being read, or could not be, still with no Home before it', () => {
    reads.spaces = undefined
    showBar(finops)
    expect(crumbs().slice(0, 2)).toEqual(['Projects', 'Finance operations'])
    expect(screen.getByRole('link', { name: 'Projects' }).getAttribute('href')).toBe('/projects')
  })

  it('names no space for a project the answer does not list', () => {
    reads.spaces = [SPACES[1]]
    showBar(finops)
    expect(crumbs()).not.toContain('Finance')
  })
})

describe('Find a project’s first row is the project’s space (N19) @SC-2302', () => {
  const showFind = (nav: PlaceNav, onChoose = vi.fn()) => {
    render(<MemoryRouter><FindProjectList nav={nav} onChoose={onChoose} /><Where /></MemoryRouter>)
    return onChoose
  }

  it('Finance first, then the projects (no search below eight); choosing it opens the space and closes', () => {
    const onChoose = showFind(finops)
    const first = screen.getAllByRole('link')[0]
    expect(first.textContent).toBe('FinanceOpen the space')
    expect(screen.queryByRole('searchbox')).toBeNull()
    fireEvent.click(first)
    expect(onChoose).toHaveBeenCalled()
    expect(screen.getByTestId('where').textContent).toBe('/spaces/finance')
  })

  it('no space row outside a project, nor until the space is known', () => {
    showFind({ ...finops, kind: 'space', id: null, name: 'Your space', homePath: '/space' })
    expect(screen.queryByTestId('project-space-row')).toBeNull()
    cleanup()
    reads.spaces = undefined
    showFind(finops)
    expect(screen.queryByTestId('project-space-row')).toBeNull()
  })
})
