// @vitest-environment jsdom
/**
 * What each panel in the slot shows (places.md §2, §3; panel-slot.md P4, P16, P20): the Projects panel, built from the
 * server's answers for the viewer, and never naming a project the server says is gone. The Spaces panel, an agent's
 * menu, none on Home and Chat (P1) and the rail place lit are in slotSpacesPanels.test.tsx.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('./slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('./slotFakes').then((m) => m.pinButton))
vi.mock('../yourSpaceMenu', () => import('./slotFakes').then((m) => m.yourSpaceMenu))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('./slotFakes').then((m) => m.newProjectDialog))
vi.mock('../../sidebar/OrgSwitcher', () => ({ OrgSwitcher: () => null }))
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ openQuestions: 0, unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => null }))
vi.mock('../../../context/NavDrawerContext', () => ({ useNavDrawer: () => ({ open: false, openDrawer: () => {}, closeDrawer: () => {} }) }))
import { notFound, project, resetServer, server, shopView, yourView } from './slotFakes'
import { renderAt, recentOf, docked, header } from './slotPanelsHarness'

beforeEach(() => {
  localStorage.clear()
  resetServer()
  server.data.getPins = []
  server.data['getPanelList:PROJECT'] = recentOf()
  server.data['getPanelList:SPACE'] = recentOf()
  server.data.getProjects = []
  server.data.getProjectSpaces = []
  server.data.getSpaces = [{ ...yourView }, { ...shopView }]
  server.data['getSpace:yours'] = yourView
  server.data['getSpace:shop'] = shopView
})

describe('the Projects panel (L8–L10)', () => {
  it('is the project of the page: its name ▾ and keep-open with its own label, no pin, then its menu (T8)', () => {
    renderAt('/projects/AGX', () => project)
    expect(docked().getAttribute('aria-label')).toBe('Agenthix menu')
    const h = within(header())
    expect(h.getByRole('button', { name: 'Agenthix, find a project' })).toBeTruthy()
    // The project shown is pinned from its switcher, where you switch; the header holds no pin (owner's walk, 5 Dec).
    expect(h.queryByTestId('pin')).toBeNull()
    expect(h.queryByRole('button', { name: /^(Pin|Unpin) / })).toBeNull()
    expect(h.getByTestId('keep-open').getAttribute('aria-label')).toBe('Let the panel float')
    expect(within(docked()).getByRole('list', { name: 'Agenthix sections' })).toBeTruthy()
    // The name takes the header's room, its full name in a tooltip (S6).
    expect(h.getByText('Agenthix').getAttribute('title')).toBe('Agenthix')
    expect(h.getByTestId('keep-open').className).toContain('p-1 ')
  })

  it('a name stays on one line, cut short where it must be, the whole name on hover; keep-open stays', () => {
    renderAt('/projects/AGX', () => ({ ...project, name: 'Finance operations' }))
    const h = within(header())
    const name = h.getByText('Finance operations')
    expect(name.className).toContain('truncate')
    expect(name.getAttribute('title')).toBe(name.textContent)
    expect(h.queryByTestId('pin')).toBeNull()
    expect(h.getByTestId('keep-open')).toBeTruthy()
  })

  it('opens its switcher to the right of the panel: the space first, Pinned, then Recent, and no Pin row', () => {
    server.data.getProjects = [
      { id: 'p1', key: 'AGX', name: 'Agenthix', isMember: true },
      { id: 'p2', key: 'WEB', name: 'Website', isMember: true },
      { id: 'p3', key: 'OPS', name: 'Ops', isMember: false },
    ]
    server.data.getPins = [{ id: 'x', kind: 'PROJECT', itemId: 'p2' }]
    server.data['getPanelList:PROJECT'] = recentOf('p1', 'p2', 'p3')
    server.data.getProjectSpaces = [{ ...shopView, projectIds: ['p1', 'p2'] }]
    renderAt('/projects/AGX', () => project)
    fireEvent.click(within(header()).getByRole('button', { name: 'Agenthix, find a project' }))
    const dialog = screen.getByRole('dialog', { name: 'Find a project' })
    expect(dialog.className).toContain('left-full')
    expect(docked().contains(dialog)).toBe(true)
    expect(within(dialog).getByTestId('project-space-row').textContent).toContain('Shop')
    expect(within(within(dialog).getByRole('region', { name: 'Pinned' })).getAllByRole('link').map((a) => a.textContent)).toEqual(['WWebsite'])
    expect(within(within(dialog).getByRole('region', { name: 'Recent' })).getAllByRole('link').map((a) => a.textContent)).toEqual(['AAgenthix', 'OOps'])
    expect(within(dialog).queryByRole('region', { name: 'Projects you’re in' })).toBeNull()
    // No Pin / Unpin row for the project shown at the foot: the page carries that pin.
    expect(within(dialog).queryByTestId('pin-current')).toBeNull()
    // Below eight projects there is no search (one rule for both switchers).
    expect(within(dialog).queryByRole('searchbox')).toBeNull()
  })

  it('choosing the project’s space in its switcher opens that space in the Spaces panel (L9)', () => {
    server.data.getProjectSpaces = [{ ...shopView, projectIds: ['p1'] }]
    renderAt('/projects/AGX', (p) => (p.startsWith('/projects/') ? project : null))
    fireEvent.click(within(header()).getByRole('button', { name: 'Agenthix, find a project' }))
    fireEvent.click(screen.getByTestId('project-space-row'))
    expect(docked().getAttribute('aria-label')).toBe('Shop menu')
  })

  it('before any project: a list panel of projects: Find, Pinned, Recent by date, New project and All projects (L10) @SC-2364', async () => {
    const at = (id: string, key: string, name: string, openedAt: string | null) =>
      ({ id, name, href: `/projects/${key}`, projectKey: key, projectName: name, openedAt })
    server.data['getPanelList:PROJECT'] = {
      pinned: [at('p4', 'WEB', 'Website', null)],
      recent: [at('p3', 'OPS', 'Ops', new Date().toISOString()), at('p8', 'OLD', 'Old budget', '2020-01-01T00:00:00.000Z')],
      nextCursor: null, unanswered: [],
    }
    renderAt('/projects')
    expect(docked().getAttribute('aria-label')).toBe('Projects menu')
    expect(within(docked()).getByRole('searchbox', { name: 'Find a project' })).toBeTruthy()
    const names = (g: string) => within(within(docked()).getByRole('region', { name: g })).getAllByRole('link').map((a) => a.textContent)
    expect(names('Pinned')).toEqual(['WWebsite'])
    expect(names('Today')).toEqual(['OOps'])
    expect(names('Earlier')).toEqual(['OOld budget'])
    expect(within(docked()).getAllByTestId('pin').map((b) => b.getAttribute('data-id'))).toEqual(['p4', 'p3', 'p8'])
    expect(within(within(docked()).getByRole('region', { name: 'Pinned' })).getByRole('link').getAttribute('title')).toBe('Website')
    const foot = within(within(docked()).getByTestId('panel-foot'))
    expect(foot.getByRole('link', { name: 'All projects →' }).getAttribute('href')).toBe('/projects')
    fireEvent.click(foot.getByRole('button', { name: 'New project' }))
    expect(screen.getByRole('dialog', { name: 'New project' })).toBeTruthy()
  })

  it('with nothing pinned or opened: says where they show, with its foot; while read, Loading… (T10)', () => {
    server.data['getPanelList:PROJECT'] = { pinned: [], recent: [], nextCursor: null, unanswered: [] }
    const { unmount } = renderAt('/projects')
    expect(within(docked()).getByTestId('panel-empty').textContent).toBe('Projects you pin or open show here.')
    expect(within(docked()).getByRole('searchbox', { name: 'Find a project' })).toBeTruthy()
    expect(within(docked()).getByRole('button', { name: 'New project' })).toBeTruthy()
    unmount()
    delete server.data['getPanelList:PROJECT']
    renderAt('/projects')
    expect(within(docked()).getByTestId('panel-loading').textContent).toBe('Loading…')
  })

  it('on a page of the project that hands the shell no menu, shows the project and its Overview, never Loading… for good', () => {
    server.data['getProjectByKey:AGX'] = { id: 'p1', key: 'AGX', name: 'Agenthix' }
    renderAt('/projects/AGX/boards/b1')
    expect(docked().getAttribute('aria-label')).toBe('Agenthix menu')
    expect(within(docked()).getByRole('link', { name: 'Overview' }).getAttribute('href')).toBe('/projects/AGX')
    expect(within(docked()).queryByTestId('panel-loading')).toBeNull()
  })

  it("beside another page, the menu kept is this person's own: made a Planner meanwhile, the work's sections go (adr-0231)", () => {
    server.data['getProjectByKey:AGX'] = { id: 'p1', key: 'AGX', name: 'Agenthix', seesWork: false }
    const worked = { ...project, sections: [...project.sections, { id: 'runs', label: 'Runs', href: '/projects/AGX?tool=runs', group: 'Agents at work' }] }
    renderAt('/projects/AGX', (p) => (p === '/projects/AGX' ? worked : null))
    expect(within(docked()).getByRole('link', { name: 'Runs' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'go /library' }))
    expect(docked().getAttribute('aria-label')).toBe('Agenthix menu')
    expect(within(docked()).queryByRole('link', { name: 'Runs' })).toBeNull()
    expect(within(docked()).getByRole('link', { name: 'Boards' })).toBeTruthy()
  })

  it('a deep link to a project the viewer cannot see: no panel of it, no name in the slot (P4, T1)', () => {
    server.errors['getProjectByKey:AUDIT'] = notFound
    renderAt('/projects/AUDIT')
    expect(docked().getAttribute('aria-label')).toBe('Projects menu')
    expect(docked().textContent).not.toContain('AUDIT')
  })

  it('beside another page, shows the last project opened, asking the server again; one now gone is dropped (P4b)', () => {
    server.data['getProjectByKey:AGX'] = { id: 'p1', key: 'AGX', name: 'Agenthix' }
    const { unmount } = renderAt('/projects/AGX', (p) => (p === '/projects/AGX' ? project : null))
    fireEvent.click(screen.getByRole('button', { name: 'go /library' }))
    expect(docked().getAttribute('aria-label')).toBe('Agenthix menu')
    expect(within(docked()).queryByRole('link', { current: 'page' })).toBeNull()
    unmount()

    server.data['getProjectByKey:AGX'] = undefined
    server.errors['getProjectByKey:AGX'] = notFound
    renderAt('/projects/AGX', (p) => (p === '/projects/AGX' ? project : null))
    fireEvent.click(screen.getByRole('button', { name: 'go /library' }))
    expect(docked().getAttribute('aria-label')).toBe('Projects menu')
    expect(docked().textContent).not.toContain('Agenthix')
  })

  it('a reload is built from the server, never from the browser: a docked project the viewer lost shows the fallback (T2)', () => {
    const first = renderAt('/projects/AGX', () => project)
    expect(docked().getAttribute('aria-label')).toBe('Agenthix menu')
    first.unmount()
    server.errors['getProjectByKey:AGX'] = notFound
    renderAt('/projects/AGX')
    expect(docked().getAttribute('aria-label')).toBe('Projects menu')
    expect(docked().textContent).not.toContain('Agenthix')
  })
})
