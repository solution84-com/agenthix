// @vitest-environment jsdom
/**
 * The phone's one drawer at 390 px, continued from PhoneDrawer.test.tsx (places.md §4, §5, L14–L17a): a project's
 * menu as the Projects row's second layer, Agents, the list panels as second layers, and keyboard focus.
 */
import { fireEvent, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('../../slot/__tests__/slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('../../slot/__tests__/slotFakes').then((m) => m.pinButton))
vi.mock('../../slot/yourSpaceMenu', () => import('../../slot/__tests__/slotFakes').then((m) => m.yourSpaceMenu))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('../../slot/__tests__/slotFakes').then((m) => m.newProjectDialog))
vi.mock('../OrgSwitcher', () => ({ OrgSwitcher: () => <button type="button">Solution84, organisations</button> }))
vi.mock('../../AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ openQuestions: 0, unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => <div data-testid="panel-rows" /> }))
vi.mock('../../../../dock/DockPhoneButton', () => ({ DockPhoneButton: () => null }))

import { NavDrawerProvider } from '../../../context/NavDrawerContext'
import { agent, failed, notFound, project, server } from '../../slot/__tests__/slotFakes'
import { Shell, show, drawer, inDrawer, openMenu, row, where, isOpen, layer, onAPhone } from './phoneDrawerHarness'

const width = window.innerWidth
beforeEach(onAPhone)
afterEach(() => {
  window.innerWidth = width
  vi.useRealTimers()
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
