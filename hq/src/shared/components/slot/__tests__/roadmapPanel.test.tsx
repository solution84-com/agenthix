// @vitest-environment jsdom
/** The Roadmap panel (roadmap.md RD1): every project's roadmap, then each project the person can open. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'dana' } } } }), logout: vi.fn() }))
vi.mock('wasp/client/operations', () => import('./slotFakes').then((m) => m.operations))
vi.mock('../../../../pins/components/PinButton', () => import('./slotFakes').then((m) => m.pinButton))
vi.mock('../../../../projects/screen/NewProjectDialog', () => import('./slotFakes').then((m) => m.newProjectDialog))
vi.mock('../../sidebar/OrgSwitcher', () => ({ OrgSwitcher: () => null }))
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../../../layouts/useShellCounts', () => ({ useShellCounts: () => ({ unreadNotifications: 0, runsInProgress: 0, runsNeedingYou: 0 }) }))
vi.mock('../../../layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null, ShellPanelRows: () => null }))
vi.mock('../../../context/NavDrawerContext', () => ({ useNavDrawer: () => ({ open: false, openDrawer: () => {}, closeDrawer: () => {} }) }))

import { AppSidebar } from '../../AppSidebar'
import { failed, resetServer, server } from './slotFakes'

const renderAt = (at: string) => render(<MemoryRouter initialEntries={[at]}><AppSidebar placeNav={null} wide /></MemoryRouter>)
const panel = () => within(screen.getByTestId('place-menu'))
const links = () => panel().getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])
const project = (key: string, name: string, over = {}) => ({ id: key, key, name, isMember: true, myRole: 'MEMBER', closedAt: null, ...over })

beforeEach(() => { resetServer(); server.data.getPins = [] })

describe('the Roadmap panel', () => {
  it('lists every project’s, then each project’s, and marks the one shown', () => {
    server.data.getProjects = [project('VANS', 'Delivery vans'), project('ME', 'me', { personalSpace: true, myRole: null }), project('BAKE', 'Bakery', { isMember: false, myRole: null })]
    renderAt('/roadmap?project=VANS')
    expect(screen.getByTestId('place-menu').getAttribute('aria-label')).toBe('Roadmap menu')
    expect(links()).toEqual([['All projects', '/roadmap'], ['YYour space', '/roadmap?project=ME'], ['DDelivery vans', '/roadmap?project=VANS'], ['BBakery', '/roadmap?project=BAKE']])
    expect(panel().getByRole('link', { current: 'page' }).textContent).toContain('Delivery vans')
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Roadmap' }).getAttribute('aria-current')).toBe('page')
  })
  it('keeps Flow when another project is chosen', () => {
    server.data.getProjects = [project('VANS', 'Delivery vans')]
    renderAt('/roadmap?view=flow')
    expect(links()).toEqual([['All projects', '/roadmap?view=flow'], ['DDelivery vans', '/roadmap?project=VANS&view=flow']])
    expect(panel().getByRole('link', { current: 'page' }).textContent).toBe('All projects')
  })
  it('says a failed read, with Try again', () => {
    server.errors.getProjects = failed
    renderAt('/roadmap')
    expect(panel().getByTestId('panel-failed')).toBeTruthy()
  })
})
