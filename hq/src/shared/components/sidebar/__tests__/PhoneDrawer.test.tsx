// @vitest-environment jsdom
/**
 * The phone's one drawer at 390 px (places.md §5, L14–L17b; panel-slot.md P12): the places as rows, a place's panel as
 * its second layer with ‹ back, a switcher replacing that layer, never a third; no right-hand project drawer.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('../../slot/__tests__/slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('../../slot/__tests__/slotFakes').then((m) => m.pinButton))
vi.mock('../../slot/yourSpaceMenu', () => import('../../slot/__tests__/slotFakes').then((m) => m.yourSpaceMenu))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('../../slot/__tests__/slotFakes').then((m) => m.newProjectDialog))
vi.mock('../OrgSwitcher', () => ({ OrgSwitcher: () => <button type="button">Solution84, organisations</button> }))
vi.mock('../../AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => <div data-testid="panel-rows" /> }))
vi.mock('../../../../dock/DockPhoneButton', () => ({ DockPhoneButton: () => null }))

import { NavDrawerProvider } from '../../../context/NavDrawerContext'
import { AppSidebar } from '../../AppSidebar'
import { MenuButton } from '../../../layouts/TopBar'
import { PlaceDrillMobileHeader } from '../../../../places/components/PlaceDrillMobileHeader'
import type { PlaceNav } from '../../../layouts/placeNavTypes'
import { railPanel } from '../../slot/slotPlaces'
import { MAIN_LINKS } from '../mainNav'
import { agent, failed, notFound, project, resetServer, server, shopView, yourView } from '../../slot/__tests__/slotFakes'

function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname + search}</output>
}

/** The shell on a phone: the top bar's ☰ (or, inside a place, its own header), the drawer, and the address. */
function Shell({ navOf }: { navOf: (path: string) => PlaceNav | null }) {
  const { pathname } = useLocation()
  const nav = navOf(pathname)
  return (
    <>
      {nav ? <PlaceDrillMobileHeader nav={nav} backHref="/projects" /> : <MenuButton />}
      <AppSidebar placeNav={nav} wide={false} />
      <Where />
    </>
  )
}

const show = (at = '/', navOf: (path: string) => PlaceNav | null = () => null) => render(
  <MemoryRouter initialEntries={[at]}><NavDrawerProvider><Shell navOf={navOf} /></NavDrawerProvider></MemoryRouter>,
)

const drawer = () => screen.getByRole('navigation', { name: 'Main' })
const inDrawer = () => within(drawer())
const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
const row = (name: string) => inDrawer().getByRole('button', { name })
const where = () => screen.getByTestId('where').textContent
const isOpen = () => drawer().className.split(' ').includes('translate-x-0')
const layer = () => drawer().getAttribute('data-layer')

const width = window.innerWidth
beforeEach(() => {
  window.innerWidth = 390
  localStorage.clear()
  resetServer()
  server.data.getPins = []
  for (const kind of ['PROJECT', 'SPACE']) server.data[`getPanelList:${kind}`] = { pinned: [], recent: [], nextCursor: null, unanswered: [] }
  server.data.getProjects = [
    { id: 'p1', key: 'AGX', name: 'Agenthix', isMember: true },
    { id: 'p2', key: 'WEB', name: 'Website relaunch', isMember: true },
  ]
  // The Projects layer before any project is its list panel (L10): what the person pinned or opened.
  server.data['getPanelList:PROJECT'] = {
    pinned: [],
    recent: [['p1', 'AGX', 'Agenthix'], ['p2', 'WEB', 'Website relaunch']].map(([id, key, name]) =>
      ({ id, name, href: `/projects/${key}`, projectKey: key, projectName: name, openedAt: new Date().toISOString() })),
    nextCursor: null, unanswered: [],
  }
  server.data.getProjectSpaces = []
  server.data.getSpaces = [{ ...yourView }, { ...shopView }]
  server.data['getSpace:yours'] = yourView
  server.data['getSpace:shop'] = shopView
  server.data.getAgents = [
    { id: 'a1', name: 'Kernel', handle: 'kernel', role: null, avatarUrl: null, isKernel: true, approval: 'deferred' },
    { id: 'a2', name: 'Writer', handle: 'writer', role: null, avatarUrl: null, isKernel: false, approval: 'deferred' },
  ]
})
afterEach(() => {
  window.innerWidth = width
  vi.useRealTimers()
})

describe('the first layer: the places (L14, L17a)', () => {
  it('keeps the organisation switcher as its header, and lists the places as 44 px rows, a chevron on each place with a panel', () => {
    show()
    openMenu()
    expect(isOpen()).toBe(true)
    expect(inDrawer().getByRole('button', { name: 'Solution84, organisations' })).toBeTruthy()
    for (const link of MAIN_LINKS) {
      const withPanel = !!railPanel(link.to) || link.to === '/agents'
      const el = withPanel ? row(link.label) : inDrawer().getByRole('link', { name: link.label })
      expect(el.className).toContain('min-h-11')
      expect(!!within(el).queryByTestId('drawer-chevron')).toBe(withPanel)
    }
    expect(inDrawer().getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/')
    expect(inDrawer().getByTestId('sidebar-foot')).toBeTruthy()
  })

  it('has no keep-open and no right-hand drawer, at either layer', () => {
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    expect(screen.queryByTestId('keep-open')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a place without a panel is a link: choosing it closes the drawer', () => {
    show('/projects/AGX')
    openMenu()
    fireEvent.click(inDrawer().getByRole('link', { name: 'Home' }))
    expect(where()).toBe('/')
    expect(isOpen()).toBe(false)
  })
})

describe('the second layer: a place’s panel (L14, L17, L17b)', () => {
  it('opens the place’s panel in the drawer, with ‹ back and ✕, and nothing navigates', () => {
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    expect(layer()).toBe('panel')
    const panel = inDrawer().getByRole('navigation', { name: 'Projects menu' })
    expect(panel.getAttribute('data-mode')).toBe('drawer')
    expect(within(panel).getByRole('link', { name: /Website relaunch/ })).toBeTruthy()
    expect(within(panel).getByRole('link', { name: /All projects/ })).toBeTruthy()
    expect(within(panel).getByRole('button', { name: 'Close the menu' })).toBeTruthy()
    expect(where()).toBe('/')
    fireEvent.click(within(panel).getByRole('button', { name: 'Back to the menu' }))
    expect(layer()).toBe('places')
    expect(isOpen()).toBe(true)
  })

  it('Esc goes back one layer, then closes; ✕ closes from the second layer', () => {
    show()
    openMenu()
    fireEvent.click(row('Spaces'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(layer()).toBe('places')
    expect(isOpen()).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(isOpen()).toBe(false)

    openMenu()
    fireEvent.click(row('Spaces'))
    fireEvent.click(inDrawer().getByRole('button', { name: 'Close the menu' }))
    expect(isOpen()).toBe(false)
  })

  it('choosing an item closes the drawer and shows the page', () => {
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    fireEvent.click(inDrawer().getByRole('link', { name: /Website relaunch/ }))
    expect(where()).toBe('/projects/WEB')
    expect(isOpen()).toBe(false)
  })

  it('draws the layer only while the drawer is open, so each open reads afresh and starts on the places (R3)', () => {
    vi.useFakeTimers()
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    fireEvent.click(inDrawer().getByRole('button', { name: 'Close the menu' }))
    expect(inDrawer().getByRole('navigation', { name: 'Projects menu' })).toBeTruthy()
    act(() => { vi.advanceTimersByTime(300) })
    expect(inDrawer().queryByRole('navigation', { name: 'Projects menu' })).toBeNull()
    openMenu()
    expect(layer()).toBe('places')
  })

  it('shows a failed read in the layer, with Try again and ‹ back', () => {
    delete server.data['getPanelList:PROJECT']
    server.errors['getPanelList:PROJECT'] = failed
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    expect(inDrawer().getByTestId('panel-failed')).toBeTruthy()
    expect(inDrawer().getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(inDrawer().getByRole('button', { name: 'Back to the menu' })).toBeTruthy()
  })

  it('shows Loading… while the read is under way', () => {
    delete server.data['getPanelList:PROJECT']
    show()
    openMenu()
    fireEvent.click(row('Projects'))
    expect(inDrawer().getByTestId('panel-loading')).toBeTruthy()
  })
})

describe('a switcher replaces the second layer, never a third (L15)', () => {
  beforeEach(() => { server.data.getPins = [{ id: 'x', kind: 'SPACE', itemId: 's1' }] })

  it('Spaces: the space’s name ▾ shows the switcher in place of the panel; ‹ back returns to the panel', () => {
    show()
    openMenu()
    fireEvent.click(row('Spaces'))
    const panel = inDrawer().getByRole('navigation', { name: 'Your space menu' })
    expect(within(panel).getByRole('list', { name: 'Your space sections' })).toBeTruthy()
    expect(within(panel).getByRole('link', { name: /All spaces/ })).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: 'Your space, switch space' }))
    expect(layer()).toBe('switcher')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(inDrawer().queryByRole('navigation', { name: 'Your space menu' })).toBeNull()
    const switcher = inDrawer().getByRole('group', { name: 'Switch space' })
    // A phone's rows have no pin: a place is pinned from its own page there.
    expect(within(switcher).getByRole('link', { name: 'Shop' })).toBeTruthy()
    expect(within(switcher).queryByTestId('pin')).toBeNull()
    fireEvent.click(within(switcher).getByRole('button', { name: 'Back' }))
    expect(layer()).toBe('panel')
    // Esc from the switcher also returns to the panel, one layer at a time.
    fireEvent.click(inDrawer().getByRole('button', { name: 'Your space, switch space' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(layer()).toBe('panel')
  })

  it('choosing a space in the switcher closes the drawer and opens it', () => {
    show()
    openMenu()
    fireEvent.click(row('Spaces'))
    fireEvent.click(inDrawer().getByRole('button', { name: 'Your space, switch space' }))
    fireEvent.click(inDrawer().getByRole('link', { name: /Shop/ }))
    expect(where()).toBe('/spaces/shop')
    expect(isOpen()).toBe(false)
  })

  it('a space the server says is not there is never named: Your space instead (R3)', () => {
    localStorage.setItem('lastSpace', JSON.stringify({ id: 's9', href: '/spaces/gone' }))
    server.errors['getSpace:gone'] = notFound
    show()
    openMenu()
    fireEvent.click(row('Spaces'))
    expect(inDrawer().getByRole('navigation', { name: 'Your space menu' })).toBeTruthy()
    expect(drawer().textContent).not.toContain('gone')
  })
})

describe('a project’s menu is the Projects row’s second layer (L16)', () => {
  const navOf = (p: string) => (p.startsWith('/projects/AGX') ? project : null)

  it('the ⋯’s last item opens the one drawer straight on the project’s menu, its section lit; a section closes it', () => {
    show('/projects/AGX?tool=boards', navOf)
    fireEvent.click(screen.getByRole('button', { name: 'Actions for this screen' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Agenthix menu ›' }))
    expect(isOpen()).toBe(true)
    const panel = inDrawer().getByRole('navigation', { name: 'Agenthix menu' })
    expect(within(panel).getAllByRole('link').map((a) => a.textContent)).toEqual(['Overview', 'Tasks3', 'Boards'])
    expect(within(panel).getByRole('link', { current: 'page' }).textContent).toBe('Boards')
    // A phone shows no pin in the menu's header, and no keep-open.
    expect(within(panel).queryByTestId('pin')).toBeNull()
    fireEvent.click(within(panel).getByRole('link', { name: /^Tasks/ }))
    expect(where()).toBe('/projects/AGX?tool=tasks')
    expect(isOpen()).toBe(false)
  })

  it('Find a project replaces the layer; choosing one keeps the section and closes the drawer', () => {
    show('/projects/AGX?tool=boards', navOf)
    openMenu()
    fireEvent.click(row('Projects'))
    fireEvent.click(inDrawer().getByRole('button', { name: 'Agenthix, find a project' }))
    expect(layer()).toBe('switcher')
    const finder = inDrawer().getByRole('group', { name: 'Find a project' })
    expect(within(finder).queryByTestId('pin')).toBeNull()
    fireEvent.click(within(finder).getByRole('link', { name: /Website relaunch/ }))
    expect(where()).toBe('/projects/WEB?tool=boards')
    expect(isOpen()).toBe(false)
  })

  it('a project the server says is gone is never named: the panel before any project instead (R3)', () => {
    server.errors['getProjectByKey:GONE'] = notFound
    show('/projects/GONE')
    openMenu()
    fireEvent.click(row('Projects'))
    expect(inDrawer().getByRole('navigation', { name: 'Projects menu' })).toBeTruthy()
    expect(drawer().textContent).not.toContain('GONE')
    expect(within(inDrawer().getByRole('navigation', { name: 'Projects menu' })).queryByTestId('pin')).toBeNull()
  })
})

describe('Agents is a row with a chevron (L17a)', () => {
  it('lists the agents, the pinned ones first, with All agents at the foot; choosing one closes the drawer', () => {
    server.data.getPins = [{ id: 'x', kind: 'AGENT', itemId: 'a2' }]
    show()
    openMenu()
    fireEvent.click(row('Agents'))
    const panel = inDrawer().getByRole('navigation', { name: 'Agents menu' })
    expect(within(within(panel).getByRole('region', { name: 'Your agents' })).getByText('Writer')).toBeTruthy()
    expect(within(within(panel).getByRole('region', { name: 'Other agents' })).getByText('Kernel')).toBeTruthy()
    expect(within(panel).getByRole('link', { name: /All agents/ }).getAttribute('href')).toBe('/agents')
    fireEvent.click(within(panel).getByRole('link', { name: /Kernel/ }))
    expect(where()).toBe('/agents/kernel')
    expect(isOpen()).toBe(false)
  })

  it('on an agent’s page, the ⋯’s last item opens the agent’s menu in the Agents layer', () => {
    show('/agents/kernel', (p) => (p.startsWith('/agents/') ? agent : null))
    fireEvent.click(screen.getByRole('button', { name: 'Actions for this screen' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Kernel menu ›' }))
    const panel = inDrawer().getByRole('navigation', { name: 'Kernel menu' })
    expect(within(panel).getByRole('list', { name: 'Kernel sections' })).toBeTruthy()
  })

  it('says when there are no agents', () => {
    server.data.getAgents = []
    show()
    openMenu()
    fireEvent.click(row('Agents'))
    expect(inDrawer().getByTestId('panel-empty').textContent).toBe('No agents yet.')
  })
})

describe('the list panels are second layers too (places.md §4, L14) @SC-2369 @SC-2374', () => {
  const nothing = { pinned: [], recent: [], nextCursor: null, unanswered: [] }
  const board = { id: 'b1', name: 'Platform', href: '/projects/AGX?tool=boards&board=b1', projectKey: 'AGX', projectName: 'Agenthix', openedAt: new Date().toISOString() }
  beforeEach(() => {
    for (const kind of ['BOARD', 'TASK', 'ARTEFACT', 'WORKSPACE', 'ROUTINE', 'WORKROOM']) server.data[`getPanelList:${kind}`] = nothing
    server.data.getMyPersonalProject = { id: 'p0', key: 'ME' }
  })

  it.each(['Boards', 'Your tasks', 'Your artefacts', 'Workspaces', 'Routines', 'Workrooms'])('%s: its row opens its panel in the drawer, with ‹ back and no keep-open', (place) => {
    show()
    openMenu()
    fireEvent.click(row(place))
    const panel = inDrawer().getByRole('navigation', { name: `${place} menu` })
    expect(panel.getAttribute('data-mode')).toBe('drawer')
    expect(within(panel).getByRole('button', { name: 'Back to the menu' })).toBeTruthy()
    expect(within(panel).queryByTestId('keep-open')).toBeNull()
    expect(within(panel).getByRole('searchbox')).toBeTruthy()
    expect(within(panel).getByTestId('panel-foot')).toBeTruthy()
  })

  it('choosing a board in the Boards layer closes the drawer and opens it; its rows carry no pin (P20)', () => {
    server.data['getPanelList:BOARD'] = { ...nothing, pinned: [{ ...board, id: 'b2', name: 'Close' }], recent: [board] }
    show()
    openMenu()
    fireEvent.click(row('Boards'))
    expect(inDrawer().getByRole('heading', { name: 'Today' })).toBeTruthy()
    expect(inDrawer().queryAllByTestId('pin')).toHaveLength(0)
    fireEvent.click(inDrawer().getByRole('link', { name: /Platform/ }))
    expect(where()).toBe('/projects/AGX?tool=boards&board=b1')
    expect(isOpen()).toBe(false)
  })

  it('Your tasks’ New task lists where in place of the layer, never a pop-up off the screen; a choice closes the drawer', () => {
    server.data.getProjects = [{ id: 'p0', key: 'ME', name: 'Personal', isMember: true, personalSpace: true }, { id: 'p1', key: 'AGX', name: 'Agenthix', isMember: true }]
    show()
    openMenu()
    fireEvent.click(row('Your tasks'))
    fireEvent.click(inDrawer().getByRole('button', { name: 'New task' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(layer()).toBe('switcher')
    const where_ = inDrawer().getByRole('group', { name: 'New task in…' })
    fireEvent.click(within(where_).getByRole('link', { name: /Agenthix/ }))
    expect(where()).toBe('/projects/AGX/tasks/new')
    expect(isOpen()).toBe(false)
  })

  it('Your tasks’ New task says in the layer when the places could not be read, with Try again (P17)', () => {
    delete server.data.getProjects
    server.errors.getProjects = failed
    show()
    openMenu()
    fireEvent.click(row('Your tasks'))
    fireEvent.click(inDrawer().getByRole('button', { name: 'New task' }))
    const where_ = within(inDrawer().getByRole('group', { name: 'New task in…' }))
    expect(where_.getByText('Your projects could not be read.')).toBeTruthy()
    expect(where_.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})

describe('keyboard focus (usability-2 M1)', () => {
  it('opening the drawer takes focus into it; closing it gives focus back to ☰', () => {
    show()
    const menu = screen.getByRole('button', { name: 'Open menu' })
    menu.focus()
    fireEvent.click(menu)
    expect(drawer().contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(menu)
  })

  it('focus stays in the drawer through a layer change and a read that lands after it', () => {
    delete server.data['getPanelList:BOARD']
    const view = show()
    const menu = screen.getByRole('button', { name: 'Open menu' })
    menu.focus()
    fireEvent.click(menu)
    const boards = row('Boards')
    boards.focus()
    fireEvent.click(boards)
    expect(layer()).toBe('panel')
    expect(drawer().contains(document.activeElement)).toBe(true)
    server.data['getPanelList:BOARD'] = { pinned: [], recent: [], nextCursor: null, unanswered: [] }
    view.rerender(<MemoryRouter initialEntries={['/']}><NavDrawerProvider><Shell navOf={() => null} /></NavDrawerProvider></MemoryRouter>)
    expect(drawer().contains(document.activeElement)).toBe(true)
    fireEvent.click(inDrawer().getByRole('button', { name: 'Back to the menu' }))
    expect(drawer().contains(document.activeElement)).toBe(true)
  })
})
