// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const ops = vi.hoisted(() => ({ role: 'ADMIN' as string }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string) => q === 'getOrgIdentity' ? { data: { name: 'Fernhill' } } : { data: { role: ops.role }, isLoading: false },
  getOrgIdentity: 'getOrgIdentity', getUserSettings: 'getUserSettings',
}))

import { AdminPanel } from '../components/AdminMenu'
import { SlotPanelContext, type SlotPanelApi } from '../../shared/components/slot/SlotContext'
import { PanelSlotContext } from '../../shared/components/slot/SlotContext'

const api: SlotPanelApi = {
  place: 'admin', mode: 'docked', pageNav: null, pathname: '', remembered: null, forget: () => {},
  keepOpen: { pressed: true, available: true, toggle: () => {} }, hold: () => {}, showDialog: () => {},
}
const slot = { enterPanel: () => {}, leavePanel: () => {}, choose: () => {}, dismiss: () => {}, focusRail: () => {}, focusOnOpen: { current: null } }

const show = (at: string) => render(
  <MemoryRouter initialEntries={[at]}>
    <PanelSlotContext.Provider value={slot as never}>
      <SlotPanelContext.Provider value={api}><AdminPanel /></SlotPanelContext.Provider>
    </PanelSlotContext.Provider>
  </MemoryRouter>,
)
afterEach(cleanup)

describe('Manage organisation’s menu, in the panel slot (polish round 2, R2.1) @SC-1189 @SC-2537', () => {
  it('is headed Manage organisation, with no way back of its own and no keep-open', () => {
    ops.role = 'ADMIN'
    show('/admin')
    const menu = screen.getByRole('navigation', { name: 'Manage organisation menu' })
    expect(within(menu).getByRole('heading', { name: 'Manage organisation' })).toBeTruthy()
    expect(within(menu).queryByRole('link', { name: /Back to/ })).toBeNull()
    expect(within(menu).queryByTestId('keep-open')).toBeNull()
  })

  it('holds the groups an admin manages, in order', () => {
    ops.role = 'ADMIN'
    show('/admin')
    const links = within(screen.getByTestId('admin-menu')).getAllByRole('link').map(a => a.textContent)
    expect(links).toEqual([
      'Overview', 'People and invitations', 'Teams', 'Agents', 'AI', 'Billing profiles', 'Usage',
      'General', 'GitHub', 'Automation', 'Runs', 'Computers', 'Memory', 'Library and skills', 'Tool risk rules', 'Sites', 'Sites for projects', 'Infrastructure',
    ])
  })

  it('marks the page the admin is on, and only it; Overview only at /admin', () => {
    ops.role = 'ADMIN'
    show('/admin/settings/runs')
    const current = () => screen.getAllByRole('link').filter(a => a.getAttribute('aria-current') === 'page').map(a => a.textContent)
    expect(current()).toEqual(['Runs'])
    cleanup()
    show('/admin/people/u1')
    expect(current()).toEqual(['People and invitations'])
  })

  it('reads AI, Billing profiles and Usage, with AI marked on the AI page @SC-2150', () => {
    ops.role = 'ADMIN'
    show('/admin/ai')
    const current = screen.getAllByRole('link').filter(a => a.getAttribute('aria-current') === 'page')
    expect(current.map(a => a.textContent)).toEqual(['AI'])
    expect(current[0].getAttribute('href')).toBe('/admin/ai')
  })

  it('shows someone who is not an admin no menu', () => {
    ops.role = 'MEMBER'
    show('/admin')
    expect(screen.queryByTestId('admin-menu')).toBeNull()
  })
})
