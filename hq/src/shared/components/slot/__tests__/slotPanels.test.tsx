// @vitest-environment jsdom
/**
 * What each panel in the slot shows (places.md §2, §3; panel-slot.md P4, P16, P20): the Spaces and Projects panels and
 * an agent's menu, built from the server's answers for the viewer, and never naming a place the server says is gone;
 * and none on Home and Chat (P1).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('./slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('./slotFakes').then((m) => m.pinButton))
vi.mock('../yourSpaceMenu', () => import('./slotFakes').then((m) => m.yourSpaceMenu))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('./slotFakes').then((m) => m.newProjectDialog))
vi.mock('../../sidebar/OrgSwitcher', () => ({ OrgSwitcher: () => null }))
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => null }))
vi.mock('../../../context/NavDrawerContext', () => ({ useNavDrawer: () => ({ open: false, openDrawer: () => {}, closeDrawer: () => {} }) }))

import { AppSidebar } from '../../AppSidebar'
import { DOCKED_KEY } from '../slotState'
import { HOVER_OPEN_MS } from '../usePanelSlot'
import type { PlaceNav } from '../../../layouts/placeNavTypes'
import { agent, notFound, project, resetServer, server, shopView, yourView } from './slotFakes'

function Go({ to }: { to: string }) {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(to)}>go {to}</button>
}

/** The shell around a page: the page's place is handed up as the root shell does. */
function WithPath({ navOf }: { navOf: (path: string) => PlaceNav | null }) {
  const { pathname } = useLocation()
  return (
    <>
      <AppSidebar placeNav={navOf(pathname)} wide />
      <Go to="/library" />
      <Go to="/" />
      <Go to="/chat" />
      <Go to="/sessions/s1" />
      <Go to="/projects" />
    </>
  )
}

function renderAt(at: string, navOf: (path: string) => PlaceNav | null = () => null) {
  return render(<MemoryRouter initialEntries={[at]}><WithPath navOf={navOf} /></MemoryRouter>)
}

/** What `getPanelList` answers for a switcher: the ids opened, newest first. */
const recentOf = (...ids: string[]) => ({ pinned: [], recent: ids.map((id) => ({ id })), nextCursor: null, unanswered: [] })

const docked = () => screen.getAllByTestId('place-menu').find((p) => p.getAttribute('data-mode') === 'docked')!
const header = () => within(docked()).getByTestId('place-menu-header')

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

describe('the Spaces panel (L5–L7)', () => {
  it('one space: its name ▾ (the switcher, to the right) and keep-open, no pin; its menu; All spaces once at the foot (T8)', () => {
    renderAt('/spaces/shop/people')
    expect(docked().getAttribute('aria-label')).toBe('Shop menu')
    const h = within(header())
    expect(h.queryByTestId('pin')).toBeNull()
    expect(h.getByTestId('keep-open').getAttribute('aria-label')).toBe('Let the panel float')
    const sections = within(within(docked()).getByRole('list', { name: 'Shop sections' })).getAllByRole('link')
    expect(sections.map((a) => a.textContent)).toEqual(['Overview', 'Projects', 'People', 'Settings'])
    expect(sections.find((a) => a.getAttribute('aria-current') === 'page')?.textContent).toBe('People')
    fireEvent.click(h.getByRole('button', { name: 'Shop, switch space' }))
    const dialog = screen.getByRole('dialog', { name: 'Switch space' })
    expect(dialog.className).toContain('left-full')
    expect(within(dialog).queryByRole('link', { name: 'All spaces →' })).toBeNull()
    expect(within(docked()).getAllByRole('link', { name: 'All spaces →' })).toHaveLength(1)
    // The space shown is pinned from its page, not from a row at the switcher's foot.
    expect(within(dialog).queryByTestId('pin-current')).toBeNull()
  })

  it('on Your space’s own page, before it hands its menu, shows Loading…, never the space last opened', () => {
    localStorage.setItem('lastSpace', JSON.stringify({ id: 's1', href: '/spaces/shop' }))
    renderAt('/space')
    expect(docked().textContent).not.toContain('Shop')
    expect(within(docked()).getByTestId('panel-loading')).toBeTruthy()
  })

  it('Your space has no pin, and no People', () => {
    renderAt('/space/projects')
    expect(docked().getAttribute('aria-label')).toBe('Your space menu')
    expect(within(header()).queryByTestId('pin')).toBeNull()
    expect(within(docked()).queryByRole('link', { name: 'People' })).toBeNull()
  })

  it('Your space has one menu wherever it is shown: its own page’s, with its Projects (S1)', () => {
    const names = () => within(within(docked()).getByRole('list', { name: 'Your space sections' })).getAllByRole('link').map((a) => a.textContent)
    const full = ['Overview', 'Conversations', 'Projects', 'Files', 'Settings']
    const { unmount } = renderAt('/space/projects')
    expect(names()).toEqual(full)
    unmount()
    renderAt('/spaces')
    expect(names()).toEqual(full)
  })

  it('a row is current only on its own address: none on Home or All spaces, Projects on Your space’s Projects (design-2 S2)', () => {
    const current = () => within(docked()).queryAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent)
    const first = renderAt('/spaces')
    expect(docked().getAttribute('aria-label')).toBe('Your space menu')
    expect(current()).toEqual([])
    first.unmount()
    const second = renderAt('/space/projects')
    expect(current()).toEqual(['Projects'])
    second.unmount()
    // Floated over Home, which needs the slot floating (P1, P8).
    localStorage.setItem(DOCKED_KEY, '0')
    renderAt('/')
    fireEvent.keyDown(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Spaces' }), { key: 'ArrowRight' })
    const over = screen.getAllByTestId('place-menu').find((p) => p.getAttribute('data-mode') === 'floating')!
    expect(over.getAttribute('aria-label')).toBe('Your space menu')
    expect(within(over).queryAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')).toEqual([])
  })

  it('on Your space’s own page, its menu gains its Projects after Conversations (S1)', () => {
    const page: PlaceNav = {
      kind: 'space', id: null, name: 'Your space', homePath: '/space', avatarUrl: null, current: 'overview',
      sections: [
        { id: 'overview', label: 'Overview', href: '/space', group: null },
        { id: 'conversations', label: 'Conversations', href: '/space?tool=conversations', group: null },
        { id: 'files', label: 'Files', href: '/space?tool=files', group: 'Files' },
      ],
    }
    renderAt('/space', () => page)
    const links = within(within(docked()).getByRole('list', { name: 'Your space sections' })).getAllByRole('link')
    expect(links.map((a) => a.textContent)).toEqual(['Overview', 'Conversations', 'Projects', 'Files'])
    expect(links[2].getAttribute('href')).toBe('/space/projects')
  })

  it('a space the viewer cannot see is never named: the panel is Your space (P4)', () => {
    server.data['getSpace:audit'] = undefined
    server.errors['getSpace:audit'] = notFound
    renderAt('/spaces/audit')
    expect(docked().getAttribute('aria-label')).toBe('Your space menu')
    expect(docked().textContent).not.toContain('audit')
  })

  it('away from a space, shows the one last opened, as the server answers for it', () => {
    localStorage.setItem('lastSpace', JSON.stringify({ id: 's1', href: '/spaces/shop' }))
    localStorage.setItem(DOCKED_KEY, '0')
    renderAt('/')
    fireEvent.keyDown(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Spaces' }), { key: 'ArrowRight' })
    const over = screen.getAllByTestId('place-menu').find((p) => p.getAttribute('data-mode') === 'floating')
    expect(over?.getAttribute('aria-label')).toBe('Shop menu')
  })
})

describe('an agent’s menu (P1)', () => {
  it('shows on the agent’s page, its name and keep-open, no pin, and Agents is lit (T8, L4)', () => {
    renderAt('/agents/kernel', () => agent)
    expect(docked().getAttribute('aria-label')).toBe('Kernel menu')
    // An agent is pinned from its own page, right of its title.
    expect(within(header()).queryByTestId('pin')).toBeNull()
    expect(within(header()).getByTestId('keep-open')).toBeTruthy()
    const agents = within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Agents' })
    expect(agents.getAttribute('aria-current')).toBe('page')
    expect(agents.getAttribute('aria-expanded')).toBeNull()
  })

  it('is not shown away from the agent’s page: the slot shows its fallback', () => {
    renderAt('/agents/kernel', (p) => (p === '/agents/kernel' ? agent : null))
    fireEvent.click(screen.getByRole('button', { name: 'go /library' }))
    expect(docked().getAttribute('aria-label')).toBe('Projects menu')
  })
})

describe('Home and Chat show no panel (P1, L4)', () => {
  const main = () => within(screen.getByRole('navigation', { name: 'Main' }))
  const lit = () => main().getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.getAttribute('aria-label'))

  it('docked: the slot is empty on Home and Chat; the rail lights Home, and nothing for Chat, which is the right rail’s; back at a place its panel is docked again', () => {
    server.data['getProjectByKey:AGX'] = { id: 'p1', key: 'AGX', name: 'Agenthix' }
    renderAt('/projects/AGX', (p) => (p === '/projects/AGX' ? project : null))
    expect(docked().getAttribute('aria-label')).toBe('Agenthix menu')
    for (const [to, place] of [['/', ['Home']], ['/chat', []], ['/sessions/s1', []]] as const) {
      fireEvent.click(screen.getByRole('button', { name: `go ${to}` }))
      expect(screen.queryAllByTestId('place-menu')).toHaveLength(0)
      expect(lit()).toEqual(place)
    }
    // Back at Projects, its panel is docked again, on the project last opened in this page session (P4b).
    fireEvent.click(screen.getByRole('button', { name: 'go /projects' }))
    expect(docked().getAttribute('aria-label')).toBe('Agenthix menu')
    expect(lit()).toEqual(['Projects'])
  })

  it('docked: a press from Home docks the place’s panel, and nothing of it floats on the next visit to Home', () => {
    renderAt('/')
    fireEvent.click(main().getByRole('link', { name: 'Boards' }))
    expect(docked().getAttribute('aria-label')).toBe('Boards menu')
    expect(screen.getAllByTestId('place-menu')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'go /' }))
    expect(screen.queryAllByTestId('place-menu')).toHaveLength(0)
    expect(lit()).toEqual(['Home'])
    fireEvent.click(main().getByRole('link', { name: 'Boards' }))
    expect(docked().getAttribute('aria-label')).toBe('Boards menu')
  })

  it('floating: a rest on a place still floats its panel over Home', () => {
    localStorage.setItem(DOCKED_KEY, '0')
    vi.useFakeTimers()
    try {
      renderAt('/spaces/shop')
      fireEvent.click(screen.getByRole('button', { name: 'go /' }))
      expect(screen.queryAllByTestId('place-menu')).toHaveLength(0)
      fireEvent.mouseEnter(main().getByRole('link', { name: 'Boards' }))
      act(() => { vi.advanceTimersByTime(HOVER_OPEN_MS) })
      expect(screen.getByTestId('place-menu').getAttribute('data-mode')).toBe('floating')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the rail place lit (L4)', () => {
  it('is the place whose panel is docked', () => {
    renderAt('/spaces/shop')
    const main = within(screen.getByRole('navigation', { name: 'Main' }))
    expect(main.getByRole('link', { name: 'Spaces' }).getAttribute('aria-current')).toBe('page')
    expect(main.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBeNull()
  })
})
