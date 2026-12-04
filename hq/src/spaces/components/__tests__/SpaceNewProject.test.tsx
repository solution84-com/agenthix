// @vitest-environment jsdom
/**
 * New project from a space's page never vanishes (states table, *New project*; usability review 2, finding 1): once
 * open, the dialog stays until the person closes it, whatever a re-read of the space says meanwhile. It keeps what was
 * typed and says why Create is refused; a refusal from hq on Create is said in the dialog, never as a silent close.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import type { SpaceViewOf } from '../../spaceView'
import { SAM, PRIYA, memberView, neitherView } from '../../pages/__tests__/spaceFixtures'

const h = vi.hoisted(() => ({
  space: undefined as unknown, spaces: [] as unknown[], shared: vi.fn(), refetched: [] as string[],
}))

vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string) => ({
    data: q === 'getSpace' ? h.space
      : q === 'getSpaces' ? h.spaces
      : q === 'getUserSettings' ? { role: 'MEMBER' }
      : q === 'getExecutionSites' ? [{ id: 'r1', siteId: 's1', label: 'fernhill-hq', status: 'ONLINE', isDefault: true }]
      : q === 'getBillingProfileChoices' ? [] : undefined,
    error: null, isLoading: false, dataUpdatedAt: 1, refetch: () => { h.refetched.push(q); return Promise.resolve() },
  }),
  useAction: (op: string) => (op === 'createProject' ? h.shared : vi.fn()),
  getSpace: 'getSpace', getSpaces: 'getSpaces', getUserSettings: 'getUserSettings', getProjects: 'getProjects',
  getProjectCards: 'getProjectCards', getExecutionSites: 'getExecutionSites', getBillingProfileChoices: 'getBillingProfileChoices',
  getSpacesWithNoAdmin: 'getSpacesWithNoAdmin', createProject: 'createProject', createPersonalProject: 'createPersonalProject',
  joinProject: 'joinProject', takeOverProject: 'takeOverProject', getPins: 'getPins', pinItem: 'pinItem', unpinItem: 'unpinItem',
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({
  AppLayout: ({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) => (
    <div><div data-testid="page-action">{action}</div>{children}</div>
  ),
}))

import { SpaceOverviewPage } from '../../pages/SpaceOverviewPage'
import { SpaceProjectsPage } from '../../pages/SpaceProjectsPage'

const FINANCE_ROW = { id: 's-fin', key: 'finance', name: 'Finance', kind: 'TEAM', admins: [SAM, PRIYA] }
const rows = (myRole: 'ADMIN' | 'MEMBER' | null) => [{ id: 's-me', key: 'person-u-sam', name: 'Sam', kind: 'PERSON', myRole: null }, { ...FINANCE_ROW, myRole }]
const REASON = "Only Finance's admins create its projects. Ask Sam or Priya."

function Where() { const l = useLocation(); return <output data-testid="where">{l.pathname}</output> }
const tree = (path: string) => (
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/spaces/:spaceKey" element={<SpaceOverviewPage />} />
      <Route path="/spaces/:spaceKey/projects" element={<SpaceProjectsPage />} />
    </Routes>
    <Where />
  </MemoryRouter>
)

/** Shown as Finance's admin, with the dialog open and a name and description typed. */
function openTyped(path = '/spaces/finance/projects') {
  h.space = memberView('ADMIN')
  h.spaces = rows('ADMIN')
  const r = render(tree(path))
  fireEvent.click(screen.getByRole('button', { name: 'New project' }))
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Quarterly close' } })
  fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: 'Month-end and quarter-end' } })
  return r
}
/** Another admin makes the person a member (or takes them out of the space), and the reads come back saying so. */
function demoted(rerender: (ui: React.ReactElement) => void, path = '/spaces/finance/projects', view: SpaceViewOf = memberView('MEMBER'), myRole: 'MEMBER' | null = 'MEMBER') {
  h.space = view
  h.spaces = rows(myRole)
  rerender(tree(path))
}
const dialog = () => screen.getByRole('dialog', { name: 'New project' })
const create = () => within(dialog()).getByRole('button', { name: 'Create project' })

beforeEach(() => { h.shared.mockReset(); h.refetched = [] })
afterEach(cleanup)

describe('New project from a space, when the person stops being its admin @SC-2307', () => {
  it('keeps the dialog open with what was typed, says why, and refuses Create with the reason', () => {
    const { rerender } = openTyped()
    demoted(rerender)
    // The page's button goes with the role; the dialog does not.
    expect(within(screen.getByTestId('page-action')).queryByRole('button', { name: 'New project' })).toBeNull()
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Quarterly close')
    expect((screen.getByLabelText('Description (optional)') as HTMLTextAreaElement).value).toBe('Month-end and quarter-end')
    expect(within(dialog()).getAllByText(REASON).length).toBeGreaterThan(0)
    expect(create().getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(create())
    expect(screen.getByRole('dialog', { name: 'No project was made in Finance' })).toBeTruthy()
    expect(h.shared).not.toHaveBeenCalled()
  })

  it('stays until the person closes it, then goes with the button', () => {
    const { rerender } = openTyped()
    demoted(rerender)
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'New project' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull()
  })

  it('on the Overview too', () => {
    const { rerender } = openTyped('/spaces/finance')
    demoted(rerender, '/spaces/finance')
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Quarterly close')
    expect(create().getAttribute('aria-disabled')).toBe('true')
  })

  it('taken out of the space altogether: the page is held on Projects while the dialog is open, then goes to the Overview', () => {
    const { rerender } = openTyped()
    demoted(rerender, '/spaces/finance/projects', neitherView(), null)
    expect(screen.getByTestId('where').textContent).toBe('/spaces/finance/projects')
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Quarterly close')
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByTestId('where').textContent).toBe('/spaces/finance')
  })

  it("an old tab's press: the dialog opens and says the refusal, rather than flashing away", () => {
    h.space = memberView('ADMIN')
    h.spaces = rows('ADMIN')
    const { rerender } = render(tree('/spaces/finance/projects'))
    fireEvent.click(screen.getByRole('button', { name: 'New project' }))
    // The dialog's own reads land: the person is a member now.
    demoted(rerender)
    expect(dialog()).toBeTruthy()
    expect(create().getAttribute('aria-disabled')).toBe('true')
  })

  it('a 403 on Create is said in the dialog, with no Try again, the form kept and the spaces read again', async () => {
    openTyped()
    h.shared.mockRejectedValue(Object.assign(new Error(`${REASON} Nothing was changed.`), { statusCode: 403 }))
    fireEvent.click(create())
    const refusal = await screen.findByRole('dialog', { name: 'The project was not made' })
    expect(refusal.textContent).toContain(REASON)
    expect(within(refusal).queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(dialog()).toBeTruthy()
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Quarterly close')
    await waitFor(() => expect(h.refetched).toContain('getSpaces'))
  })

  it('a failure that may pass keeps Try again', async () => {
    openTyped()
    h.shared.mockRejectedValue(Object.assign(new Error('Failed to fetch'), {}))
    fireEvent.click(create())
    const failed = await screen.findByRole('dialog', { name: 'The project was not made' })
    expect(within(failed).getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})
