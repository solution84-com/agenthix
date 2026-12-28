// @vitest-environment jsdom
/** The Roadmap panel (roadmap.md RD1): every project's roadmap, then those the person pinned or opened last, and any other by its name. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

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

const renderAt = (at: string) => render(<MemoryRouter initialEntries={[at]}><AppSidebar placeNav={null} wide /></MemoryRouter>)
const panel = () => within(screen.getByTestId('place-menu'))
const links = () => panel().getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])
const project = (key: string, name: string, over = {}) => ({ id: key, key, name, isMember: true, myRole: 'MEMBER', closedAt: null, ...over })

beforeEach(() => { resetServer(); server.data.getPins = [] })

const opened = (...ids: string[]) => { server.data['getPanelList:PROJECT'] = { pinned: [], recent: ids.map(id => ({ id })), nextCursor: null } }
const find = (text: string) => fireEvent.change(panel().getByRole('searchbox', { name: 'Find a project' }), { target: { value: text } })

describe('the Roadmap panel @SC-2435', () => {
  it('has All projects, then those pinned and opened last, and marks the one shown; never every project', () => {
    server.data.getProjects = [project('VANS', 'Delivery vans'), project('ME', 'me', { personalSpace: true, myRole: null }), project('BAKE', 'Bakery', { isMember: false, myRole: null }), project('OVEN', 'Ovens')]
    server.data.getPins = [{ kind: 'PROJECT', itemId: 'BAKE' }]
    opened('VANS')
    renderAt('/roadmap?project=VANS')
    expect(screen.getByTestId('place-menu').getAttribute('aria-label')).toBe('Roadmap menu')
    expect(links()).toEqual([['All projects', '/roadmap'], ['BBakery', '/roadmap?project=BAKE'], ['DDelivery vans', '/roadmap?project=VANS']])
    expect(panel().getByRole('link', { current: 'page' }).textContent).toContain('Delivery vans')
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Roadmap' }).getAttribute('aria-current')).toBe('page')
  })
  it('finds any other by name, Your space among them @SC-2479', () => {
    server.data.getProjects = [project('VANS', 'Delivery vans'), project('ME', 'me', { personalSpace: true, myRole: null }), project('OVEN', 'Ovens')]
    opened()
    renderAt('/roadmap?view=timeline')
    expect(links()).toEqual([['All projects', '/roadmap?view=timeline']])
    expect(panel().getByText('Projects you pin or open show here.')).toBeTruthy()
    find('ove')
    expect(links().slice(1)).toEqual([['OOvens', '/roadmap?project=OVEN&view=timeline']])
    find('your')
    expect(links().slice(1)).toEqual([['YYour space', '/roadmap?project=ME&view=timeline']])
    find('nothing')
    expect(panel().getByText('No project matches.')).toBeTruthy()
  })
  it('keeps Flow when another project is chosen', () => {
    server.data.getProjects = [project('VANS', 'Delivery vans')]
    opened('VANS')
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
