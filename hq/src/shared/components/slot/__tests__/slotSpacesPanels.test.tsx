// @vitest-environment jsdom
/**
 * What each panel in the slot shows, continued from slotPanels.test.tsx (places.md §2, §3; panel-slot.md P4, P16, P20):
 * the Spaces panel and an agent's menu, never naming a place the server says is gone; none on Home and Chat (P1); and
 * the rail place lit (L4).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'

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
import { DOCKED_KEY } from '../slotState'
import { HOVER_OPEN_MS } from '../usePanelSlot'
import type { PlaceNav } from '../../../layouts/placeNavTypes'
import { agent, notFound, project, resetServer, server, shopView, yourView } from './slotFakes'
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
