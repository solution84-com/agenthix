// @vitest-environment jsdom
/** A space's Overview, landing page and Projects, per view (spaces-screens.md N10–N15, §6; spaces.md S9a, S16). */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import type { SpaceViewOf } from '../../spaceView'
import { AUDIT, COSTING, FACT, OLD, OPS, guestView, memberView, neitherView, orgAdminView, personView } from './spaceFixtures'

type Read = { data?: unknown; error?: unknown; isLoading?: boolean }
const h = vi.hoisted(() => ({ space: {} as Read, args: [] as unknown[], role: 'MEMBER', noAdmin: {} as Read, noAdminAsked: false, listed: undefined as unknown }))
const recordOpen = vi.hoisted(() => vi.fn(() => Promise.resolve()))

vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string, args: unknown, opts?: { enabled?: boolean }) => {
    if (q === 'getSpacesWithNoAdmin' && opts?.enabled !== false) h.noAdminAsked = true
    const r: Read = q === 'getSpace' ? (h.args.push(args), h.space)
      : q === 'getUserSettings' ? { data: { role: h.role } }
      : q === 'getProjects' ? { data: h.listed }
      : q === 'getSpacesWithNoAdmin' && opts?.enabled !== false ? h.noAdmin : { data: undefined }
    return { data: r.data, error: r.error ?? null, isLoading: !!r.isLoading, dataUpdatedAt: Date.now(), refetch: vi.fn() }
  },
  useAction: () => vi.fn(),
  getSpace: 'getSpace', getProjects: 'getProjects', getUserSettings: 'getUserSettings', getSpacesWithNoAdmin: 'getSpacesWithNoAdmin',
  getExecutionSites: 'getExecutionSites', getBillingProfileChoices: 'getBillingProfileChoices', getProjectCards: 'getProjectCards',
  joinProject: 'joinProject', getPins: 'getPins', pinItem: 'pinItem', unpinItem: 'unpinItem', recordOpen,
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({
  AppLayout: ({ children, title, titlePin, subtitle, action, breadcrumbs }: { children: React.ReactNode; title?: string; titlePin?: React.ReactNode; subtitle?: string; action?: React.ReactNode; breadcrumbs?: { label: string }[] }) => (
    <div>
      <nav aria-label="crumbs">{breadcrumbs?.map(c => c.label).join(' / ')}</nav>
      {title && <div><h1>{title}</h1>{titlePin}</div>}{subtitle && <p>{subtitle}</p>}<div data-testid="page-action">{action}</div>{children}
    </div>
  ),
}))
vi.mock('../../../projects/screen/NewProjectDialog', () => ({
  NewProjectDialog: ({ open, spaceId, yourSpace }: { open: boolean; spaceId?: string; yourSpace?: boolean }) =>
    (open ? <div data-testid="new-project-dialog">{yourSpace ? 'your space' : spaceId}</div> : null),
}))
vi.mock('../../../projects/screen/TakeOver', () => ({
  useTakeOver: () => ({ ask: vi.fn(), dialogs: null }),
  ProjectFactCard: ({ fact }: { fact: { name: string } }) => <article data-testid="fact-card">{fact.name}</article>,
}))

import { SpaceOverviewPage } from '../SpaceOverviewPage'
import { SpaceProjectsPage, YourSpaceProjectsPage } from '../SpaceProjectsPage'

function Where() { const l = useLocation(); return <output data-testid="where">{l.pathname + l.search}</output> }

function show(path: string, view?: SpaceViewOf) {
  if (view) h.space = { data: view }
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/spaces/:spaceKey" element={<SpaceOverviewPage />} />
        <Route path="/spaces/:spaceKey/projects" element={<SpaceProjectsPage />} />
        <Route path="/space/projects" element={<YourSpaceProjectsPage />} />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  )
}
const projectNames = () => screen.queryAllByTestId('space-project').map(p => p.getAttribute('data-name'))
const text = () => document.body.textContent ?? ''

beforeEach(() => { h.space = {}; h.args = []; h.role = 'MEMBER'; h.noAdmin = {}; h.noAdminAsked = false; h.listed = undefined; recordOpen.mockClear() })
afterEach(cleanup)

describe('Overview, for a member (N10) @SC-2299', () => {
  it('shows the description, admins and people line, the reminder, and open projects with closed ones folded', () => {
    show('/spaces/finance', memberView())
    expect(h.args[0]).toEqual({ key: 'finance' })
    expect(screen.getByRole('heading', { name: 'Finance' })).toBeTruthy()
    expect(screen.getByText('Money in and out')).toBeTruthy()
    expect(screen.getByText('Admins: Sam, Priya. 6 people')).toBeTruthy()
    expect(screen.getByText(/Being here never gives you the work of one/)).toBeTruthy()
    const closed = screen.getByText('Closed · 1').closest('details')!
    expect(closed.open).toBe(false)
    expect(within(closed).getByText('Old budget')).toBeTruthy()
    expect(screen.getByText(/1 Feb 2027 – 31 May 2027 · Only its people see it · You're a member/)).toBeTruthy()
    expect(screen.getByText(/Ongoing · Everyone in the space sees its tasks · You're a member/)).toBeTruthy()
    // On a phone every row puts its facts under its name, the same way whatever their length.
    for (const row of screen.getAllByTestId('space-project')) expect(row.className).toMatch(/\bflex-col\b.*\bsm:flex-row\b/)
  })

  it('offers New project to the space’s admins only, opening the dialog in this space', () => {
    show('/spaces/finance', memberView('MEMBER'))
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull()
    cleanup()
    show('/spaces/finance', memberView('ADMIN'))
    fireEvent.click(screen.getByRole('button', { name: 'New project' }))
    expect(screen.getByTestId('new-project-dialog').textContent).toBe('s-fin')
  })
})

describe('Overview, in through a project (N11) @SC-2299', () => {
  it('says how they are in it and shows only what the view holds, with no people line', () => {
    show('/spaces/finance', guestView())
    expect(screen.getByText("You're in Finance through Launch costing.")).toBeTruthy()
    expect(screen.getByText('Admins: Sam, Priya.')).toBeTruthy()
    expect(text()).not.toMatch(/people/)
    expect(projectNames()).toEqual(['Launch costing'])
  })
})

describe('The landing page, for someone in neither (N12, SR12) @SC-2299', () => {
  it('shows name, description, whom to ask and organisation-open projects; never people, a count or New project', () => {
    show('/spaces/finance', neitherView())
    expect(screen.getByText('Ask Sam or Priya to join.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Projects whose tasks everyone in the organisation sees' })).toBeTruthy()
    expect(projectNames()).toEqual(['Launch costing'])
    expect(text()).not.toMatch(/\d+ (people|person|projects?)\b/)
    expect(screen.queryByText(/All projects/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull()
  })

  it('says whom to ask once when nothing there is open to them: the landing line asks, the empty list does not (N12, N15)', () => {
    show('/spaces/finance', neitherView([]))
    expect(screen.getByText('Ask Sam or Priya to join.')).toBeTruthy()
    expect(screen.getByText('Nothing here you can see yet.')).toBeTruthy()
    expect(text().match(/Ask /g)).toHaveLength(1)
  })
})

describe('An org admin outside the space (S9a) @SC-2299', () => {
  it('has no New project, and is sent to Settings to appoint when it has no admin', () => {
    h.role = 'ADMIN'
    h.noAdmin = { data: [{ id: 's-fin', name: 'Finance', key: 'finance' }] }
    show('/spaces/finance', orgAdminView([]))
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull()
    expect(screen.getByText('No admin.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Appoint one in Settings' }).getAttribute('href')).toBe('/spaces/finance/settings')
  })

  it('sees on Projects the projects it can see and the rest only as facts', () => {
    show('/spaces/finance/projects', orgAdminView())
    expect(projectNames()).toEqual(['Launch costing'])
    expect(screen.getAllByTestId('fact-card').map(f => f.textContent)).toEqual([FACT.name])
    expect(screen.getByText(/You see that these exist, not their work/)).toBeTruthy()
  })

  it('folds a closed project they are not in under Closed, as the space folds its own (N13, S9b; design review 2, S3)', () => {
    const closed = { ...FACT, id: 'p-done', key: 'DONE', name: 'Quarterly reconciliation', closedAt: new Date('2026-12-04T10:00:00Z') }
    show('/spaces/finance/projects', { ...orgAdminView(), facts: [FACT, closed] })
    expect(screen.getByText('Projects you are not in · 2')).toBeTruthy()
    const fold = screen.getByText('Closed · 1').closest('details')!
    expect(within(fold).getAllByTestId('fact-card').map(f => f.textContent)).toEqual(['Quarterly reconciliation'])
    const open = screen.getAllByTestId('fact-card').filter(f => !fold.contains(f))
    expect(open.map(f => f.textContent)).toEqual([FACT.name])
  })

  it('told how they are in it when they are in one of its projects: N11’s line, not "You’re not in" (design review 2, S4)', () => {
    show('/spaces/finance', orgAdminView())
    expect(screen.getByText(/^You're not in Finance\. As an organisation admin/)).toBeTruthy()
    cleanup()
    show('/spaces/finance', { ...orgAdminView(), projects: [{ ...COSTING, isMember: true, joinable: false }] })
    expect(screen.getByText("You're in Finance through Launch costing.")).toBeTruthy()
    expect(screen.queryByText(/You're not in Finance/)).toBeNull()
  })
})

describe('"No admin" is told to org admins only (S8)', () => {
  const NONE = { data: [{ id: 's-fin', name: 'Finance', key: 'finance' }] }
  const noWordOfIt = () => {
    expect(text()).not.toMatch(/no admin/i)
    expect(screen.queryByRole('link', { name: 'Appoint one in Settings' })).toBeNull()
  }

  it('an org admin who is a member of it is told too, beside its people line', () => {
    h.role = 'ADMIN'
    h.noAdmin = NONE
    show('/spaces/finance', { ...memberView(), admins: [] })
    expect(screen.getByText(/^No admin\. 6 people/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Appoint one in Settings' })).toBeTruthy()
  })

  it('reads which spaces have no admin, and believes it over the admins listed', () => {
    h.role = 'ADMIN'
    h.noAdmin = { data: [] }
    show('/spaces/finance', orgAdminView([]))
    expect(h.noAdminAsked).toBe(true)
    noWordOfIt()
  })

  it('until that read answers, or when it fails, goes by the admins hq sent', () => {
    h.role = 'ADMIN'
    h.noAdmin = { error: new Error('down') }
    show('/spaces/finance', orgAdminView([]))
    expect(screen.getByText('No admin.')).toBeTruthy()
  })

  it('a member, a guest and someone in neither are told nothing of it, and never ask', () => {
    h.noAdmin = NONE
    show('/spaces/finance', { ...memberView(), admins: [] })
    expect(screen.getByText('6 people')).toBeTruthy()
    noWordOfIt()
    cleanup()
    show('/spaces/finance', { ...guestView(), admins: [] })
    noWordOfIt()
    cleanup()
    show('/spaces/finance', { ...neitherView(), admins: [] })
    expect(screen.getByText('Ask an organisation admin.')).toBeTruthy()
    noWordOfIt()
    cleanup()
    show('/spaces/finance', { ...neitherView([]), admins: [] })
    expect(screen.getByText('Ask an organisation admin.')).toBeTruthy()
    expect(screen.getByText('Nothing here you can see yet.')).toBeTruthy()
    expect(text().match(/Ask /g)).toHaveLength(1)
    noWordOfIt()
    expect(h.noAdminAsked).toBe(false)
  })

  it('a space admin who is not an org admin is told nothing of it either', () => {
    h.noAdmin = NONE
    show('/spaces/finance', { ...memberView('ADMIN'), admins: [] })
    noWordOfIt()
    expect(h.noAdminAsked).toBe(false)
  })
})

describe('Projects (N13, N15) @SC-2316', () => {
  it('shows cards with dates, access and membership, closed ones folded', () => {
    show('/spaces/finance/projects', memberView())
    expect(projectNames()).toEqual([OPS.name, AUDIT.name, COSTING.name, OLD.name])
    const closed = screen.getByText('Closed · 1').closest('details')!
    expect(closed.open).toBe(false)
    // A closed project's card says when it was closed, never "Ongoing" (design review S4).
    // On the card it leads the facts line, which is the one card's (one line, joined by ·).
    const facts = within(closed).getAllByTestId('project-facts').map(f => f.textContent)
    expect(facts[0]).toMatch(/^Closed \d+ Nov 2026 · /)
    expect(facts.join(' ')).not.toMatch(/Ongoing/)
    expect(screen.getByText('Projects')).toBeTruthy()
  })

  it('draws each as the Projects screen’s card, its description from the same read, its facts beside it', () => {
    h.listed = [{ id: OPS.id, description: 'Books and payroll' }]
    show('/spaces/finance/projects', memberView())
    const ops = screen.getAllByTestId('space-project').find(c => c.getAttribute('data-name') === OPS.name)!
    expect(within(ops).getByTestId('project-card')).toBeTruthy()
    expect(within(ops).getAllByText('Books and payroll').length).toBeGreaterThan(0)
    // A project that read does not hold is drawn without a description.
    const audit = screen.getAllByTestId('space-project').find(c => c.getAttribute('data-name') === AUDIT.name)!
    expect(within(audit).queryByText('No description')).toBeNull()
    expect(within(audit).getAllByTestId('project-facts')[0].textContent).toMatch(/· You're a member$/)
    // One Closed fold, the Projects screen's.
    expect(screen.getByText('Closed · 1').closest('summary')!.className).toMatch(/list-none/)
  })

  it('says N15’s empty words to an admin and to anyone else', () => {
    show('/spaces/finance/projects', memberView('ADMIN', []))
    expect(screen.getByText('No projects here yet.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'New project' })).toBeTruthy()
    cleanup()
    show('/spaces/finance/projects', memberView('MEMBER', []))
    expect(screen.getByText('Nothing here you can see yet. Ask Sam or Priya.')).toBeTruthy()
  })

  it('starts its breadcrumb with the space, as a project’s does, its length known before the read (N18) @SC-2302', () => {
    show('/spaces/finance/projects', memberView())
    expect(screen.getByRole('navigation', { name: 'crumbs' }).textContent).toBe('Finance / Projects')
    cleanup()
    show('/spaces/finance', memberView())
    expect(screen.getByRole('navigation', { name: 'crumbs' }).textContent).toBe('Finance / Overview')
    cleanup()
    h.space = { isLoading: true }
    show('/spaces/finance/projects')
    expect(screen.getByRole('navigation', { name: 'crumbs' }).textContent).toBe('… / Projects')
  })

  it('sends someone without Projects to the Overview', () => {
    show('/spaces/finance/projects', neitherView())
    expect(screen.getByTestId('where').textContent).toBe('/spaces/finance')
  })
})

describe('Your space @SC-2302', () => {
  it('reads the viewer’s own space at /space/projects, whose New project opens on Your space (N14)', () => {
    show('/space/projects', personView())
    expect(h.args[0]).toEqual({ key: null })
    expect(screen.getByRole('heading', { name: 'Your space' })).toBeTruthy()
    expect(projectNames()).toEqual(['Personal'])
    fireEvent.click(screen.getByRole('button', { name: 'New project' }))
    expect(screen.getByTestId('new-project-dialog').textContent).toBe('your space')
    expect(screen.getByRole('navigation', { name: 'crumbs' }).textContent).toBe('Your space / Projects')
  })

  it('never draws a person space at a key address', () => {
    show('/spaces/person-u-dana/projects', personView())
    expect(screen.getByTestId('where').textContent).toBe('/space/projects')
  })
})

describe('Every state (§6) @SC-2321', () => {
  it('shows the page skeleton while it is read', () => {
    h.space = { isLoading: true }
    show('/spaces/finance')
    expect(screen.getByTestId('space-skeleton')).toBeTruthy()
  })

  it('says a failed read in hq’s words with Try again', () => {
    h.space = { error: new Error('down') }
    show('/spaces/finance')
    expect(screen.getByText('The space could not be read')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('says Not found for a key that names nothing, with no Try again, and offers the way on to All spaces', () => {
    h.space = { error: Object.assign(new Error('Not found'), { statusCode: 404 }) }
    show('/spaces/nowhere')
    expect(screen.getByText('Not found')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    // The breadcrumb's way on is All spaces too, not the address that was not found.
    expect(screen.getByRole('navigation', { name: 'crumbs' }).textContent).toBe('Spaces')
    fireEvent.click(screen.getByRole('button', { name: 'All spaces' }))
    expect(screen.getByTestId('where').textContent).toBe('/spaces')
  })
})

describe('a team space’s pin, right of its page title (N6a; owner’s decision, 5 Dec) @SC-2301', () => {
  it('is there for every standing, just after the title, so a space found through All spaces can be pinned', () => {
    for (const view of [memberView('ADMIN'), memberView(), guestView(), neitherView(), orgAdminView()]) {
      show('/spaces/finance', view)
      const title = screen.getByRole('heading', { level: 1, name: view.name })
      expect(title.nextElementSibling).toBe(screen.getByRole('button', { name: `Pin ${view.name}` }))
      cleanup()
    }
  })

  it('is not on Your space, which is always pinned', () => {
    show('/space/projects', personView())
    expect(screen.queryByRole('button', { name: /^(Pin|Unpin) / })).toBeNull()
  })
})

describe('a team space’s open, recorded in HQ for the switchers’ Recent (navigation L13)', () => {
  it('is recorded once its page has read it, for every standing that sees the page', () => {
    for (const view of [memberView('ADMIN'), memberView(), guestView(), neitherView(), orgAdminView()]) {
      show('/spaces/finance', view)
      expect(recordOpen).toHaveBeenCalledTimes(1)
      expect(recordOpen).toHaveBeenCalledWith({ kind: 'SPACE', itemId: view.id })
      cleanup()
      recordOpen.mockClear()
    }
  })

  it('is not recorded while the space is read, nor when it could not be', () => {
    h.space = { isLoading: true }
    show('/spaces/finance')
    h.space = { error: Object.assign(new Error('Not found'), { statusCode: 404 }) }
    show('/spaces/nowhere')
    expect(recordOpen).not.toHaveBeenCalled()
  })

  it('is never recorded for Your space', () => {
    show('/space/projects', personView())
    expect(recordOpen).not.toHaveBeenCalled()
  })
})
