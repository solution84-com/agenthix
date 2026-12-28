// @vitest-environment jsdom
/**
 * A choice made in a floating panel goes there inside the app, never by a page load. In a browser React may redraw
 * between a click's capture and bubble phases, so a panel that closed itself on capture was gone before its link heard
 * the click, and the browser followed the link itself. `flushSync` between the phases stands in for that redraw: a
 * test's own click runs in one go, and would pass either way.
 */
import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { flushSync } from 'react-dom'
import { MemoryRouter, useLocation } from 'react-router'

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
import { DOCKED_KEY } from '../slotState'
import { resetServer, server, yourView } from './slotFakes'

const Where = () => <output data-testid="where">{useLocation().pathname}</output>
const floatingPanel = () => screen.queryAllByTestId('place-menu').find((p) => p.getAttribute('data-mode') === 'floating') ?? null

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem(DOCKED_KEY, '0')
  resetServer()
  server.data['getSpace:yours'] = yourView
  server.data.getProjects = []
  server.data.getPins = []
  const board = { ref: { kind: 'BOARD', id: 'b1' }, name: 'Platform', href: '/projects/AGX/boards/platform', projectKey: 'AGX', projectName: 'Agenthix', openedAt: new Date().toISOString() }
  server.data['getPanelList:BOARD'] = { pinned: [], recent: [board], nextCursor: null }
})

it('a link in a floating panel is followed by the app, and the panel closes', () => {
  render(<MemoryRouter initialEntries={['/projects']}><AppSidebar placeNav={null} wide /><Where /></MemoryRouter>)
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Boards' }))
  const link = within(floatingPanel()!).getByRole('link', { name: /Platform/ })
  link.addEventListener('click', () => flushSync(() => {}), { once: true })
  // False when the app took the click: a browser would otherwise load the link's page.
  expect(fireEvent.click(link)).toBe(false)
  expect(screen.getByTestId('where').textContent).toBe(link.getAttribute('href'))
  expect(floatingPanel()).toBeNull()
})
