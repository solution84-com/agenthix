// @vitest-environment jsdom
/**
 * A list panel's foot (panel-slot.md P16, P17): Your tasks' New task asks where first, in a pop-up to the right of the
 * panel; its places' reads have their loading and failed states. Its other actions and All links are in
 * `listPanels.test.tsx`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('./slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('./slotFakes').then((m) => m.pinButton))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('./slotFakes').then((m) => m.newProjectDialog))
vi.mock('../../sidebar/OrgSwitcher', () => ({ OrgSwitcher: () => null }))
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ openQuestions: 0, unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => null }))
vi.mock('../../../context/NavDrawerContext', () => ({ useNavDrawer: () => ({ open: false, openDrawer: () => {}, closeDrawer: () => {} }) }))

import { AppSidebar } from '../../AppSidebar'
import { failed, resetServer, server } from './slotFakes'

function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname}{search}</output>
}

function renderAt(at: string) {
  return render(<MemoryRouter initialEntries={[at]}><AppSidebar placeNav={null} wide /><Where /></MemoryRouter>)
}

const docked = () => screen.getAllByTestId('place-menu').find((p) => p.getAttribute('data-mode') === 'docked')!
const inPanel = () => within(docked())
const foot = () => within(inPanel().getByTestId('panel-foot'))
const nothing = { pinned: [], recent: [], nextCursor: null, unanswered: [] }

beforeEach(() => {
  resetServer()
  server.data.getPins = []
  server.data.getProjects = []
  server.data.getProjectSpaces = []
  server.data.getMyPersonalProject = { id: 'p0', key: 'ME' }
})

describe('the foot’s New task', () => {
  it('opens a pop-up to the right of the panel listing where; Esc closes only it', () => {
    server.data['getPanelList:TASK'] = nothing
    server.data.getProjects = [{ id: 'p1', key: 'AGX', name: 'Agenthix product', isMember: true, myRole: 'MEMBER', personalOwnerId: null }]
    renderAt('/tasks')
    fireEvent.click(foot().getByRole('button', { name: 'New task' }))
    const pop = screen.getByRole('dialog', { name: 'New task in' })
    expect(pop.className).toContain('left-full')
    expect(within(pop).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/projects/AGX/tasks/new', '/projects/ME/tasks/new'])
    fireEvent.keyDown(within(pop).getAllByRole('link')[0], { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'New task in' })).toBeNull()
    expect(docked().getAttribute('aria-label')).toBe('Your tasks menu')
  })

  it('while its places are read, Esc on New task closes it, and focus goes to the first place once read (P11)', () => {
    server.data['getPanelList:TASK'] = nothing
    delete server.data.getMyPersonalProject
    const view = renderAt('/tasks')
    const button = foot().getByRole('button', { name: 'New task' })
    button.focus()
    fireEvent.click(button)
    expect(within(screen.getByRole('dialog', { name: 'New task in' })).getByText('Loading…')).toBeTruthy()
    fireEvent.keyDown(button, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'New task in' })).toBeNull()
    expect(document.activeElement).toBe(button)
    expect(docked().getAttribute('aria-label')).toBe('Your tasks menu')

    fireEvent.click(button)
    server.data.getProjects = [{ id: 'p1', key: 'AGX', name: 'Agenthix product', isMember: true, myRole: 'MEMBER', personalOwnerId: null }]
    view.rerender(<MemoryRouter initialEntries={['/tasks']}><AppSidebar placeNav={null} wide /><Where /></MemoryRouter>)
    const first = within(screen.getByRole('dialog', { name: 'New task in' })).getAllByRole('link')[0]
    expect(first.getAttribute('href')).toBe('/projects/AGX/tasks/new')
    expect(document.activeElement).toBe(first)
  })
})

describe('the foot’s New task when its places could not be read (P17, handler 7)', () => {
  it('says your projects could not be read, with Try again, not a list of Your space alone', () => {
    server.data['getPanelList:TASK'] = nothing
    delete server.data.getProjects
    server.errors.getProjects = failed
    renderAt('/tasks')
    fireEvent.click(foot().getByRole('button', { name: 'New task' }))
    const pop = within(screen.getByRole('dialog', { name: 'New task in' }))
    expect(pop.getByText('Your projects could not be read.')).toBeTruthy()
    expect(pop.queryByText('Loading…')).toBeNull()
    fireEvent.click(pop.getByRole('button', { name: 'Try again' }))
    expect(server.refetch).toHaveBeenCalled()
  })

  it('while your projects are still being read (its quiet retries), says Loading…, never Your space alone', () => {
    server.data['getPanelList:TASK'] = nothing
    delete server.data.getProjects
    renderAt('/tasks')
    fireEvent.click(foot().getByRole('button', { name: 'New task' }))
    const pop = within(screen.getByRole('dialog', { name: 'New task in' }))
    expect(pop.getByText('Loading…')).toBeTruthy()
    expect(pop.queryAllByRole('link')).toHaveLength(0)
  })

  it('both reads failed: says so, never Loading… for ever, and focus goes to Try again', () => {
    server.data['getPanelList:TASK'] = nothing
    delete server.data.getMyPersonalProject
    delete server.data.getProjects
    server.errors.getProjects = failed
    server.errors.getMyPersonalProject = failed
    renderAt('/tasks')
    fireEvent.click(foot().getByRole('button', { name: 'New task' }))
    const pop = within(screen.getByRole('dialog', { name: 'New task in' }))
    expect(pop.queryByText('Loading…')).toBeNull()
    expect(pop.queryAllByRole('link')).toHaveLength(0)
    expect(pop.getByText('The places for a new task could not be read.')).toBeTruthy()
    expect(document.activeElement).toBe(pop.getByRole('button', { name: 'Try again' }))
  })
})

describe('the foot’s look (M3)', () => {
  it('the foot’s action is muted; only All … is in the link colour', () => {
    server.data['getPanelList:BOARD'] = nothing
    renderAt('/boards')
    expect(foot().getByRole('link', { name: 'New board' }).className).not.toContain('text-link')
    expect(foot().getByRole('link', { name: 'All boards →' }).className).toContain('text-link')
  })
})
