// @vitest-environment jsdom
/**
 * A space's Overview and landing page, per view (spaces-screens.md N10–N12; spaces.md S8, S9a, S16). Its Projects, Your
 * space, every state, its pin and its open recorded are in SpaceProjectsStates.test.tsx.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, cleanup, within, fireEvent } from '@testing-library/react'
import { COSTING, FACT, guestView, memberView, neitherView, orgAdminView } from './spaceFixtures'

vi.mock('wasp/client/operations', () => import('./spacePageFakes').then((m) => m.operations))
vi.mock('../../../shared/layouts/AppLayout', () => import('./spacePageFakes').then((m) => m.appLayout))
vi.mock('../../../projects/screen/NewProjectDialog', () => import('./spacePageFakes').then((m) => m.newProjectDialog))
vi.mock('../../../projects/screen/TakeOver', () => import('./spacePageFakes').then((m) => m.takeOver))

import { h, resetFakes } from './spacePageFakes'
import { show, projectNames, text } from './spacePagesHarness'

beforeEach(resetFakes)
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
