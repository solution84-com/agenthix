// @vitest-environment jsdom
/** A press on a rail place returns to the last page opened in it; pressed again there, it opens its landing page (P10). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'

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

import { AppSidebar } from '../../AppSidebar'
import { ViewerContext } from '../../../viewer'
import { SETTLE_MS } from '../useLastPages'
import { resetServer, server, yourView } from './slotFakes'

let go: ReturnType<typeof useNavigate>
function Where() {
  const { pathname, search } = useLocation()
  go = useNavigate()
  return <output data-testid="where">{pathname + search}</output>
}
const shell = (viewer = 'u1') => <MemoryRouter initialEntries={['/projects']}><ViewerContext.Provider value={viewer}><AppSidebar placeNav={null} wide /></ViewerContext.Provider><Where /></MemoryRouter>
const settle = () => act(() => { vi.advanceTimersByTime(SETTLE_MS) })
const open = (to: string) => { act(() => { void go(to) }); settle() }
const press = (name: string) => { fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name })); settle() }
const where = () => screen.getByTestId('where').textContent
const docked = () => screen.getAllByTestId('place-menu').find((p) => p.getAttribute('data-mode') === 'docked')?.getAttribute('data-slot-place')

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetServer()
  server.data['getSpace:yours'] = yourView
  server.data.getProjects = []
  server.data.getPins = []
})
afterEach(() => { vi.useRealTimers() })

describe('a press on a rail place (P10)', () => {
  it('returns to the page last open in it, its section included; in it already, opens its landing page', () => {
    render(shell())
    open('/projects/AGX?tool=tasks')
    press('Routines')
    expect(where()).toBe('/routines')
    press('Projects')
    expect(where()).toBe('/projects/AGX?tool=tasks')
    press('Projects')
    expect(where()).toBe('/projects')
    press('Routines')
    press('Projects')
    expect(where()).toBe('/projects')
  })

  it('a board opened from the Boards panel is Boards\' page, with the Boards panel, though its address is a project\'s', () => {
    render(shell())
    server.data['getPanelList:BOARD'] = { pinned: [], recent: [{ id: 'b1', name: 'Platform', href: '/projects/AGX?tool=boards&board=b1', projectKey: 'AGX', projectName: 'Agenthix', openedAt: new Date().toISOString() }], nextCursor: null, unanswered: [] }
    press('Boards')
    fireEvent.click(screen.getByRole('link', { name: /Platform/ }))
    settle()
    expect(docked()).toBe('boards')
    press('Routines')
    press('Boards')
    expect(where()).toBe('/projects/AGX?tool=boards&board=b1')
    expect(docked()).toBe('boards')
    press('Projects')
    expect(where()).toBe('/projects')
  })

  it('never keeps the open conversation or an open file, which are not the place\'s', () => {
    render(shell())
    open('/projects/AGX?tool=tasks&c=conv1')
    press('Routines')
    press('Projects')
    expect(where()).toBe('/projects/AGX?tool=tasks')
  })

  it('forgets every page when another person signs in', () => {
    const { rerender } = render(shell())
    open('/projects/AGX?tool=tasks')
    press('Routines')
    rerender(shell('u2'))
    press('Projects')
    expect(where()).toBe('/projects')
  })
})
