// @vitest-environment jsdom
/**
 * A space's Projects and Your space's, per view (spaces-screens.md N13–N15, §6), every state, a team space's pin, and
 * its open recorded for the switchers' Recent; continued from SpaceOverviewProjects.test.tsx.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, cleanup, within, fireEvent } from '@testing-library/react'
import { AUDIT, COSTING, OLD, OPS, guestView, memberView, neitherView, orgAdminView, personView } from './spaceFixtures'

vi.mock('wasp/client/operations', () => import('./spacePageFakes').then((m) => m.operations))
vi.mock('../../../shared/layouts/AppLayout', () => import('./spacePageFakes').then((m) => m.appLayout))
vi.mock('../../../projects/screen/NewProjectDialog', () => import('./spacePageFakes').then((m) => m.newProjectDialog))
vi.mock('../../../projects/screen/TakeOver', () => import('./spacePageFakes').then((m) => m.takeOver))

import { h, recordOpen, resetFakes } from './spacePageFakes'
import { show, projectNames } from './spacePagesHarness'

beforeEach(resetFakes)
afterEach(cleanup)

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

  it('says there is no such space for a key that names nothing, with no Try again, and offers the way on to All spaces', () => {
    h.space = { error: Object.assign(new Error('Not found'), { statusCode: 404 }) }
    show('/spaces/nowhere')
    expect(screen.getByRole('heading', { name: 'There is no space nowhere here' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    // The breadcrumb's way on is All spaces too, not the address that was not found.
    expect(screen.getByRole('navigation', { name: 'crumbs' }).textContent).toBe('Spaces / Not found')
    fireEvent.click(screen.getByRole('link', { name: 'Go to all spaces' }))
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
