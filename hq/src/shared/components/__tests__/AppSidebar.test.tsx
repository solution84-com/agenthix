// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

// --- Module mocks ---
// lucide-react: the real icons, but the ones the sidebar draws are plain nulls, which keeps the render light.

vi.mock('wasp/client/auth', () => ({
  useAuth: () => ({ data: { identities: { username: { id: 'testuser' } } } }),
  logout: vi.fn(),
}))

const me = vi.hoisted(() => ({ role: 'MEMBER' }))
vi.mock('wasp/client/operations', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getFeatures: 'getFeatures',
  getDemoInfo: 'getDemoInfo',
  useQuery: (q: string) => ({ data: q === 'getUserSettings' ? { role: me.role } : undefined }),
  getOrgIdentity: 'getOrgIdentity',
  getUserSettings: 'getUserSettings',
}))

vi.mock('lucide-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('lucide-react')>()),
  AudioLines: () => null,
  House: () => null,
  MessageSquare: () => null,
  UserRound: () => null,
  FolderKanban: () => null,
  FolderGit2: () => null,
  Bot: () => null,
  CircleDot: () => null,
  Library: () => null,
  Building2: () => null,
  Settings: () => null,
  ShieldCheck: () => null,
  ChevronLeft: () => null,
  LogOut: () => null,
  Pin: () => null,
  PinOff: () => null,
  X: () => null,
  // The drilled-in panel's section icons.
  LayoutDashboard: () => null, MessagesSquare: () => null, SquareCheck: () => null, Kanban: () => null,
  GanttChart: () => null, Play: () => null, Repeat: () => null, Folder: () => null, Diamond: () => null,
  BookOpen: () => null, GitBranch: () => null, Users: () => null, Brain: () => null, Activity: () => null,
  Gauge: () => null, ScrollText: () => null, Circle: () => null,
}))

const counts = { openQuestions: 0, unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }
vi.mock('../../layouts/useShellCounts', () => ({ useShellCounts: () => counts }))
vi.mock('../../layouts/ShellPanelButtons', () => ({
  ShellPanelButtons: () => React.createElement('div', { 'data-testid': 'panel-buttons' }),
  ShellPanelRows: () => React.createElement('div', { 'data-testid': 'panel-rows' }),
}))

const mobile = { value: false }
vi.mock('../sidebar/OrgSwitcher', () => ({ OrgSwitcher: ({ collapsed }: { collapsed: boolean }) => <p data-testid="org">{collapsed ? 'picture' : 'row'}</p> }))
vi.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => mobile.value }))

// Controllable NavDrawer mock — state is mutated per test via mockNavDrawer
const mockCloseDrawer = vi.fn()
const mockNavDrawer = { open: false, openDrawer: vi.fn(), closeDrawer: mockCloseDrawer, toggleDrawer: vi.fn(), layer: null as string | null, setLayer: vi.fn() }

vi.mock('../../context/NavDrawerContext', () => ({
  useNavDrawer: () => mockNavDrawer,
  NavDrawerProvider: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
}))

// Import AFTER all vi.mock declarations
import { AppSidebar } from '../AppSidebar'

// --- Helpers ---

const PLACES = ['Home', 'Chat', 'Spaces', 'Roadmap', 'Projects', 'Boards', 'Your tasks', 'Your artefacts', 'Workspaces', 'Routines', 'Workrooms', 'Agents']

function renderSidebar(props: Partial<React.ComponentProps<typeof AppSidebar>> = {}, path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppSidebar {...props} />
    </MemoryRouter>,
  )
}

const nav = () => screen.getByRole('navigation', { name: 'Main' })
const placeLabels = () => within(nav()).getAllByRole('link').map((a) => a.getAttribute('aria-label') ?? a.textContent)

beforeEach(() => {
  vi.clearAllMocks()
  mockNavDrawer.open = false
  mobile.value = false
  me.role = 'MEMBER'
  counts.runsNeedingYou = 0
})

// --- Tests ---

describe('the phone: the main drawer @SC-220', () => {
  it('slides in from the left when open, and is off-screen when closed', () => {
    mobile.value = true
    mockNavDrawer.open = true
    const { unmount } = renderSidebar()
    expect(nav().className.split(' ')).toContain('translate-x-0')
    unmount()
    mockNavDrawer.open = false
    renderSidebar()
    expect(nav().className.split(' ')).toContain('-translate-x-full')
  })

  it('closes when a place is chosen', () => {
    mobile.value = true
    mockNavDrawer.open = true
    renderSidebar()
    fireEvent.click(screen.getByText('Home').closest('a')!)
    expect(mockCloseDrawer).toHaveBeenCalled()
  })

  it('opens a place’s panel as the second layer from its row, without closing', () => {
    mobile.value = true
    mockNavDrawer.open = true
    renderSidebar()
    fireEvent.click(within(nav()).getByRole('button', { name: 'Projects' }))
    expect(mockNavDrawer.setLayer).toHaveBeenCalledWith('projects')
    expect(mockCloseDrawer).not.toHaveBeenCalled()
  })

  it('lists the places as rows in three groups, the organisation with ✕ first, and Notifications, Runs and you in the foot @SC-2369 @SC-2538', () => {
    mobile.value = true
    mockNavDrawer.open = true
    renderSidebar()
    // A place with a panel is a row that opens its panel as the drawer's second layer (L14); the others are links.
    const rows = [...nav().querySelectorAll('a, button')].map((e) => e.textContent ?? '').filter((t) => PLACES.includes(t))
    expect(rows).toEqual(PLACES)
    expect(screen.getAllByTestId('places-divider').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByTestId('org').textContent).toBe('row')
    const foot = screen.getByTestId('sidebar-foot')
    expect(within(foot).getByText('testuser')).toBeTruthy()
    expect(within(foot).getByTestId('panel-rows')).toBeTruthy()
    expect(screen.queryByTestId('panel-buttons')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close the menu' }))
    expect(mockCloseDrawer).toHaveBeenCalled()
  })

  it('is 300 px wide over the screen', () => {
    mobile.value = true
    renderSidebar()
    expect(nav().className.split(' ')).toContain('w-[300px]')
  })

  it('opens on the places, even inside a place (L14)', () => {
    mobile.value = true
    renderSidebar({ placeNav: { kind: 'project', id: 'p1', name: 'Agenthix', homePath: '/projects/AGX', avatarUrl: null, current: 'overview', sections: [] } })
    expect(within(nav()).getByText('Home')).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: 'Agenthix menu' })).toBeNull()
  })
})

describe('the rail @SC-011 @SC-150 @SC-2435', () => {
  it('lists the places in three groups with a divider between, each an icon alone, named by a tooltip; Chat is the right rail’s (D20, polish round 1 F6)', () => {
    renderSidebar()
    expect(placeLabels().filter((l) => l !== 'Voice lab' && l !== 'Voice playground')).toEqual(PLACES.filter((p) => p !== 'Chat'))
    const order = [...nav().querySelectorAll('a, [data-testid="places-divider"]')].map((e) => e.getAttribute('aria-label') ?? 'divider')
    expect(order.slice(0, order.indexOf('Agents') + 1)).toEqual(['Home', 'Spaces', 'Roadmap', 'divider', 'Projects', 'Boards', 'Your tasks', 'Your artefacts', 'Workspaces', 'Routines', 'Workrooms', 'divider', 'Agents'])
    expect(screen.getByRole('link', { name: 'Your tasks' }).getAttribute('href')).toBe('/tasks')
    expect(screen.queryByText('You')).toBeNull()
    expect(screen.getByRole('link', { name: 'Spaces' }).textContent).toBe('')
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Your artefacts' }).getAttribute('href')).toBe('/artefacts')
    // Library left the rail for a card on the organisation page (L1).
    expect(screen.queryByRole('link', { name: 'Library' })).toBeNull()
    expect(['Boards', 'Workspaces', 'Routines'].map((n) => screen.getByRole('link', { name: n }).getAttribute('href'))).toEqual(['/boards', '/workspaces', '/routines'])
    expect(screen.getByTestId('org').textContent).toBe('picture')
  })

  it('shows a place’s name as a tooltip on hover and on keyboard focus, and keeps it as the link’s name @SC-2358', () => {
    renderSidebar()
    const link = screen.getByRole('link', { name: 'Home' })
    expect(link.getAttribute('title')).toBeNull()
    fireEvent.mouseEnter(link)
    expect(screen.getByTestId('tooltip').textContent).toBe('Home')
    fireEvent.mouseLeave(link)
    expect(screen.queryByTestId('tooltip')).toBeNull()
    fireEvent.focus(screen.getByRole('link', { name: 'Agents' }))
    expect(screen.getByTestId('tooltip').textContent).toBe('Agents')
  })

  it('is 56 px wide, and the phone’s drawer keeps the labels', () => {
    renderSidebar()
    expect(nav().className.split(' ')).toContain('w-14')
    expect(nav().className).not.toContain('72px')
  })

  it('has no pinned projects, no Organisation or Settings place, and no collapse button', () => {
    renderSidebar()
    expect(screen.queryByRole('region', { name: 'Pinned' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Organisation' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull()
    expect(screen.queryByRole('button', { name: /navigation$/ })).toBeNull()
  })

  it('has no foot: Manage, Notifications, Runs and you are on the right rail (polish round 1, G3) @SC-2536', () => {
    me.role = 'ADMIN'
    renderSidebar()
    expect(screen.queryByTestId('sidebar-foot')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Manage' })).toBeNull()
    expect(screen.queryByRole('button', { name: /account menu/ })).toBeNull()
  })

  it('marks the place you are on: no icon on the Library or Organisation pages, Projects in a project (its panel’s place, L4), Spaces on Your space and on a space @SC-2358', () => {
    const { unmount } = renderSidebar({}, '/skills')
    expect(screen.queryByRole('link', { current: 'page' })).toBeNull()
    unmount()
    const org = renderSidebar({}, '/org')
    expect(screen.queryByRole('link', { current: 'page' })).toBeNull()
    org.unmount()
    const second = renderSidebar({}, '/projects/AGX')
    expect(screen.getByRole('link', { name: 'Projects' }).getAttribute('aria-current')).toBe('page')
    second.unmount()
    // A project's own boards are its tool, not the rail's Boards.
    const third = renderSidebar({}, '/projects/AGX/boards/b1')
    expect(screen.getByRole('link', { name: 'Boards' }).getAttribute('aria-current')).toBeNull()
    third.unmount()
    const fourth = renderSidebar({}, '/routines')
    expect(screen.getByRole('link', { name: 'Routines' }).getAttribute('aria-current')).toBe('page')
    fourth.unmount()
    const fifth = renderSidebar({}, '/spaces/finance/projects')
    expect(screen.getByRole('link', { name: 'Spaces' }).getAttribute('aria-current')).toBe('page')
    fifth.unmount()
    renderSidebar({}, '/space')
    expect(screen.getByRole('link', { name: 'Spaces' }).getAttribute('aria-current')).toBe('page')
  })

  it('gives Your tasks no count: what needs the person lives in Runs only (D9) @SC-2358', () => {
    counts.runsNeedingYou = 2
    renderSidebar()
    expect(screen.getByRole('link', { name: 'Your tasks' }).textContent).toBe('')
  })

  it("leads Workrooms to every project's Workroom on one page, and marks it there", () => {
    renderSidebar({}, '/workrooms')
    const link = screen.getByRole('link', { name: 'Workrooms' })
    expect(link.getAttribute('href')).toBe('/workrooms')
    expect(link.getAttribute('aria-current')).toBe('page')
  })

  it('highlights none of the places on the Runs history', () => {
    renderSidebar({}, '/runs')
    expect(within(nav()).queryAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')).toEqual([])
  })

  it('a browser that has chosen no place shows no panel outside a place, docked or not (the rail at rest)', () => {
    const { unmount } = renderSidebar({}, '/runs')
    expect(screen.queryByTestId('place-menu')).toBeNull()
    expect(screen.getByRole('link', { name: 'Projects' }).getAttribute('aria-current')).toBeNull()
    unmount()
    renderSidebar({}, '/')
    expect(screen.queryByTestId('place-menu')).toBeNull()
  })

  it('once a place is chosen, its panel follows the person onto a page without one (R2), but never onto Home or Chat (P1)', () => {
    renderSidebar({}, '/')
    fireEvent.click(screen.getByRole('link', { name: 'Projects' }))
    expect(screen.getByTestId('place-menu').getAttribute('aria-label')).toBe('Projects menu')
    fireEvent.click(screen.getByRole('link', { name: 'Agents' }))
    expect(screen.getByTestId('place-menu').getAttribute('aria-label')).toBe('Projects menu')
    fireEvent.click(screen.getByRole('link', { name: 'Home' }))
    expect(screen.queryByTestId('place-menu')).toBeNull()
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page')
    fireEvent.click(screen.getByRole('link', { name: 'Agents' }))
    expect(screen.getByTestId('place-menu').getAttribute('aria-label')).toBe('Projects menu')
    localStorage.clear()
  })
})

describe('Manage organisation in the panel slot (polish round 2, R2.1) @SC-2537', () => {
  it('docks its menu beside the left rail on its pages, whether panels are kept open or float, lighting no left place', () => {
    me.role = 'ADMIN'
    for (const docked of ['true', 'false']) {
      localStorage.setItem('panelSlotDocked', docked)
      const view = renderSidebar({}, '/admin/people')
      const menu = screen.getByRole('navigation', { name: 'Manage organisation menu' })
      expect(menu.getAttribute('data-mode')).toBe('docked')
      expect(within(nav()).queryAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page')).toEqual([])
      view.unmount()
    }
    localStorage.clear()
  })

  it('leaving it, the slot shows what was chosen before, not Manage’s menu', () => {
    me.role = 'ADMIN'
    localStorage.setItem('panelSlotDocked', 'true')
    renderSidebar({}, '/admin')
    fireEvent.click(screen.getByRole('link', { name: 'Boards' }))
    expect(screen.queryByRole('navigation', { name: 'Manage organisation menu' })).toBeNull()
    expect(screen.getByTestId('place-menu').getAttribute('aria-label')).toBe('Boards menu')
    localStorage.clear()
  })

  it('in the phone’s drawer, lists its sections after the places, the open one lit @SC-2538', () => {
    me.role = 'ADMIN'
    mobile.value = true
    mockNavDrawer.open = true
    renderSidebar({}, '/admin/teams')
    const section = screen.getByRole('region', { name: 'Manage organisation' })
    expect(within(section).getByRole('link', { name: 'Teams' }).getAttribute('aria-current')).toBe('page')
    expect(Boolean(screen.getByRole('link', { name: 'Home' }).compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
    expect(Boolean(section.compareDocumentPosition(screen.getByTestId('sidebar-foot')) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
    mobile.value = false
    mockNavDrawer.open = false
  })
})
