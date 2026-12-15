// @vitest-environment jsdom
/** The Projects page: projects only, pinned first then by latest activity, the ones you are not in apart, one New project. */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

// The ui package resolves its own copy of lucide-react (and React), which cannot render here: its icons are blanked.
const uiLucideReactPath = vi.hoisted(() => {
  const uiEntry = require.resolve('@agenthix/ui/projects')
  return require('node:module').createRequire(uiEntry).resolve('lucide-react')
})
vi.mock(uiLucideReactPath, async (importOriginal) => {
  const icon = () => null
  return { ...(await importOriginal<object>()), Search: icon, ChevronDown: icon, X: icon, Plus: icon, MoreHorizontal: icon }
})

const data = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
const reorder = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string) => ({ data: data.value[q], isLoading: false }),
  useAction: (a: string) => (a === 'reorderPins' ? reorder : vi.fn()),
  createProject: 'createProject', createPersonalProject: 'createPersonalProject', getUserSettings: 'getUserSettings', getProjects: 'getProjects', getProducts: 'getProducts', getPrograms: 'getPrograms',
  getExecutionSites: 'getExecutionSites', getProjectCards: 'getProjectCards', getBillingProfileChoices: 'getBillingProfileChoices',
  getProjectSpaces: 'getProjectSpaces', getSpaces: 'getSpaces', getSpace: 'getSpace', getOrgAdminProjectFacts: 'getOrgAdminProjectFacts',
  getPins: 'getPins', pinItem: 'pinItem', unpinItem: 'unpinItem', reorderPins: 'reorderPins',
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({
  AppLayout: ({ children, action }: { children: React.ReactNode; action: React.ReactNode }) => <div>{action}{children}</div>,
}))
vi.mock('../../../shared/components/NoExecutionSiteNotice', () => ({ NoExecutionSiteNotice: () => null, useNoExecutionSite: () => false }))

import { ProjectsPage } from '../../pages/ProjectsPage'

const open = () => render(<MemoryRouter initialEntries={['/projects']}><ProjectsPage /></MemoryRouter>)

const project = (id: string, key: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, key, name, description: null, productId: null, programId: null, executionSiteId: 's1', personalOwnerId: null,
  isMember: true, myRole: 'MEMBER', updatedAt: '2026-11-01T00:00:00.000Z', ...extra,
})
const line = (projectId: string, extra: Record<string, unknown> = {}) => ({
  projectId, isMember: true, needsYouCount: 0, runningCount: 0, lastRunAt: null, openCount: 0, lastActivityAt: null, ...extra,
})
const hrefs = (region: HTMLElement) => within(region).getAllByRole('link').map(a => a.getAttribute('href'))

beforeEach(() => {
  data.value = {
    getProjects: [project('p1', 'WEB', 'Website Redesign'), project('p2', 'MKT', 'Marketing Website', { myRole: 'VIEWER' })],
    getProducts: [], getPrograms: [], getExecutionSites: [], getProjectCards: { cards: [] },
  }
})
afterEach(cleanup)

describe('the Projects page lists projects only @SC-654', () => {
  it('has no views to switch and one plain New project button', () => {
    open()
    expect(screen.queryByRole('navigation', { name: 'Views' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'More ways to add' })).toBeNull()
    expect(screen.getByRole('button', { name: 'New project' })).toBeTruthy()
  })

  it('opens the one New project form', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'New project' }))
    expect(screen.getByRole('dialog', { name: 'New project' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create project' })).toBeTruthy()
  })
})

describe('a project card @SC-656', () => {
  it('says what needs you, what runs and what is open, in that order, or No open tasks', () => {
    data.value.getProjectCards = { cards: [line('p1', { needsYouCount: 2, runningCount: 1, openCount: 6 }), line('p2')] }
    open()
    const states = screen.getAllByTestId('project-state').map(s => s.textContent)
    expect(states).toContain('2 need you · 1 running · 6 open')
    expect(states).toContain('No open tasks')
    expect(screen.queryByText(/Quiet|board/)).toBeNull()
  })

  it('says its dates, who sees its tasks and whether you are in it, as a space’s Projects does (N13)', () => {
    data.value.getProjects = [
      project('p1', 'WEB', 'Website Redesign', { accessLevel: 'SPACE', startsOn: '2027-02-01T00:00:00.000Z', finishesOn: '2027-05-31T00:00:00.000Z' }),
      project('p2', 'MKT', 'Marketing Website', { accessLevel: 'OPEN', isMember: false, myRole: null }),
    ]
    open()
    const facts = screen.getAllByTestId('project-facts').map(f => f.textContent)
    expect(facts).toContain("1 Feb 2027 – 31 May 2027 · Everyone in the space sees its tasks · You're a member")
    expect(facts).toContain('Ongoing · Everyone in the organisation sees its tasks')
  })

  it.each([['ADMIN', "You're an admin"], ['MEMBER', "You're a member"], ['PLANNER', "You're a Planner"], ['VIEWER', "You're a Viewer"]])('says what you are in it: %s', (myRole, says) => {
    data.value.getProjects = [project('p1', 'WEB', 'Website Redesign', { accessLevel: 'PRIVATE', myRole })]
    open()
    expect(screen.getAllByTestId('project-facts')[0].textContent).toBe(`Ongoing · Only its people see it · ${says}`)
  })

  it('shows nothing for a missing description', () => {
    open()
    expect(screen.queryByText('No description')).toBeNull()
  })
})

describe('the order of the list', () => {
  it('lists the projects by their latest activity', () => {
    data.value.getProjects = [project('p1', 'WEB', 'Website Redesign'), project('p2', 'MKT', 'Marketing Website'), project('p3', 'HR', 'HR policies')]
    data.value.getProjectCards = { cards: [
      line('p1', { lastActivityAt: '2026-11-02T00:00:00.000Z' }),
      line('p2', { lastActivityAt: '2026-11-05T00:00:00.000Z' }),
      line('p3', { lastActivityAt: '2026-11-03T00:00:00.000Z' }),
    ] }
    open()
    expect(hrefs(screen.getByRole('region', { name: 'Projects' }))).toEqual(['/projects/MKT', '/projects/HR', '/projects/WEB'])
  })

  it('puts the projects you are not in last, under Other projects you can see, with no way to join one (adr-0232) @SC-590', () => {
    data.value.getProjects = [project('p9', 'QTR', 'Quarterly report', { isMember: false, myRole: null }), project('p1', 'WEB', 'Website Redesign')]
    data.value.getProjectCards = { cards: [line('p9', { isMember: false, needsYouCount: 3, openCount: 3 }), line('p1')] }
    open()
    const group = screen.getByRole('region', { name: 'Other projects you can see · 1' })
    expect(hrefs(group)).toEqual(['/projects/QTR'])
    // Not in it: what needs a person there is not "you".
    expect(within(group).getAllByTestId('project-state')[0].textContent).toBe('3 open')
    expect(hrefs(screen.getByRole('region', { name: 'Projects' }))).toEqual(['/projects/WEB'])
    expect(within(group).queryByRole('button', { name: 'Join' })).toBeNull()
    expect(screen.queryByText('Look →')).toBeNull()
  })
})

describe('pinned projects first', () => {
  const pinned = () => {
    data.value.getProjects = [project('p1', 'WEB', 'Website Redesign'), project('p2', 'MKT', 'Marketing Website'), project('p3', 'HR', 'HR policies')]
    data.value.getPins = [
      { id: 'x3', kind: 'PROJECT', itemId: 'p3', name: 'HR policies', href: '/projects/HR', avatarUrl: null },
      { id: 'xb', kind: 'BOARD', itemId: 'b1', name: 'Launch', href: '/projects/WEB/boards/b1', avatarUrl: null },
      { id: 'x2', kind: 'PROJECT', itemId: 'p2', name: 'Marketing Website', href: '/projects/MKT', avatarUrl: null },
    ]
  }

  it('lists the pinned projects first, in their order, then yours', () => {
    pinned()
    open()
    expect(hrefs(screen.getByRole('region', { name: 'Pinned' }))).toEqual(['/projects/HR', '/projects/MKT'])
    expect(hrefs(screen.getByRole('region', { name: 'Projects' }))).toEqual(['/projects/WEB'])
    expect(screen.getByRole('heading', { name: 'Your projects' })).toBeTruthy()
  })

  it('gives each card its pin, saying what pinning does, pressed on the pinned ones', () => {
    pinned()
    open()
    const pins = screen.getAllByRole('button', { name: /^(Pin|Unpin):/ })
    expect(pins.map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'false'])
    expect(pins[2].getAttribute('aria-label')).toBe('Pin: shows it on Home and in the chat bar')
  })

  it('has no Pinned group when nothing is pinned', () => {
    open()
    expect(screen.queryByRole('region', { name: 'Pinned' })).toBeNull()
  })

  it('Edit moves a pinned project earlier or later, the other pins keeping their places', () => {
    pinned()
    open()
    const region = within(screen.getByRole('region', { name: 'Pinned' }))
    fireEvent.click(region.getByRole('button', { name: 'Edit' }))
    expect((region.getByRole('button', { name: 'Move HR policies earlier' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(region.getByRole('button', { name: 'Move HR policies later' }))
    expect(reorder).toHaveBeenCalledWith({ pinIds: ['xb', 'x2', 'x3'] })
  })
})

describe('the no-match line @SC-158', () => {
  it('names the search, and never speaks of filters', () => {
    open()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search projects' }), { target: { value: 'intra' } })
    expect(screen.getByText('No project matches “intra”')).toBeTruthy()
    expect(screen.queryByText(/filters/)).toBeNull()
  })
})

describe('Your personal projects @SC-1061', () => {
  it('groups them apart, marked Only you, Personal among them as Your space › Projects lists it', () => {
    data.value.getProjects = [
      project('p1', 'WEB', 'Website Redesign'),
      project('p5', 'TAX', 'Tax return 2026', { personalOwnerId: 'u1', personalSpace: false }),
      project('p6', 'MY', 'Personal', { personalOwnerId: 'u1', personalSpace: true }),
    ]
    open()
    const group = within(screen.getByRole('region', { name: 'Your personal projects' }))
    expect(group.getAllByText('Tax return 2026').length).toBeGreaterThan(0)
    expect(group.getAllByText('Personal').length).toBeGreaterThan(0)
    expect(group.getAllByText('Only you')).toHaveLength(2)
    // Personal is never pinned from here: it is Your space, on the rail.
    expect(group.getAllByRole('button', { name: /^Pin/ })).toHaveLength(1)
  })

  it('shows Personal alone rather than No projects yet', () => {
    data.value.getProjects = [project('p6', 'MY', 'Personal', { personalOwnerId: 'u1', personalSpace: true })]
    open()
    expect(screen.queryByText('No projects yet')).toBeNull()
    expect(screen.getAllByText('Personal').length).toBeGreaterThan(0)
  })
})

describe('the Projects page by space (spaces screens N22) @SC-2302', () => {
  beforeEach(() => {
    data.value.getProjects = [
      project('p1', 'WEB', 'Website Redesign'),
      project('p2', 'OPS', 'Finance operations', { isMember: false, myRole: null }),
      project('p3', 'TALK', 'Conference talk', { personalOwnerId: 'me' }),
      project('p4', 'AUD', '2025 audit', { closedAt: '2026-11-30T10:00:00.000Z' }),
    ]
    data.value.getProjectSpaces = [
      { id: 'fin', key: 'finance', name: 'Finance', kind: 'TEAM', projectIds: ['p2'] },
      { id: 'shop', key: 'shop', name: 'Shop', kind: 'TEAM', projectIds: ['p1', 'p4'] },
      { id: 'me', key: 'person-me', name: 'Dana', kind: 'PERSON', projectIds: ['p3'] },
    ]
  })

  it('groups the cards: Your space first, then the spaces they work in, then where they are in none; closed folded', () => {
    open()
    const headings = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)
    expect(headings).toEqual(['Your space', 'Shop', 'Finance'])
    expect(screen.getByRole('link', { name: 'Your space' }).getAttribute('href')).toBe('/space')
    expect(screen.getByRole('link', { name: 'Finance' }).getAttribute('href')).toBe('/spaces/finance')
    const finance = screen.getByRole('region', { name: 'Finance' })
    expect(within(finance).getByText('Others you can see · 1')).toBeTruthy()
    const shop = screen.getByRole('region', { name: 'Shop' })
    const fold = within(shop).getByText('Closed · 1').closest('details')!
    expect(fold.open).toBe(false)
    expect(within(fold).getAllByText('2025 audit').length).toBeGreaterThan(0)
  })

  it('lists Personal in the Your space group, where getProjectSpaces puts it', () => {
    data.value.getProjects = [...(data.value.getProjects as object[]), project('p9', 'ME', 'Personal', { personalOwnerId: 'me', personalSpace: true })]
    data.value.getProjectSpaces = [
      ...(data.value.getProjectSpaces as Array<{ kind: string; projectIds: string[] }>).map(s => (s.kind === 'PERSON' ? { ...s, projectIds: [...s.projectIds, 'p9'] } : s)),
    ]
    open()
    const yours = within(screen.getByRole('region', { name: 'Your space' }))
    expect(yours.getAllByText('Personal').length).toBeGreaterThan(0)
    expect(yours.getAllByText('Conference talk').length).toBeGreaterThan(0)
  })

  it('draws the cards ungrouped while the spaces are not read, never hiding them', () => {
    delete data.value.getProjectSpaces
    open()
    expect(screen.getAllByText('Website Redesign').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Finance operations').length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { name: 'Shop' })).toBeNull()
    expect(screen.getByText('Closed · 1')).toBeTruthy()
  })
})
