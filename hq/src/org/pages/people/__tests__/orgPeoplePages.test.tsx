// @vitest-environment jsdom
// Organisation › People, one person, and the fleet admin role shown there. Reset password, Remove and Erase are in
// orgPersonActions.test.tsx.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent, waitFor, within } from '@testing-library/react'

// Where ui has its own copy of lucide-react, the icons ui renders here are stubbed by that path, so no second React
// renders. Where ui shares hq's copy, as on CI and in the image, the path is hq's, and every other icon stays real.
const uiLucideReactPath = vi.hoisted(() => {
  const uiEntry = require.resolve('@agenthix/ui/primitives')
  return require('node:module').createRequire(uiEntry).resolve('lucide-react')
})
vi.mock(uiLucideReactPath, async (importOriginal) => {
  const icon = () => null
  return { ...(await importOriginal<object>()), Search: icon, ChevronDown: icon, Loader2: icon, Plus: icon, Check: icon, X: icon }
})

vi.mock('wasp/client/operations', () => import('./orgPeopleFakes').then((m) => m.operations))
vi.mock('../../../../shared/layouts/AppLayout', () => import('./orgPeopleFakes').then((m) => m.appLayout))
vi.mock('../../../../shared/hooks/useAgentImageUrl', () => ({ useAgentImageUrl: () => null }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))

import { OrgPeoplePage } from '../OrgPeoplePage'
import { OrgPersonPage } from '../OrgPersonPage'
import { data, errors, actions, action, person, dana, row, at } from './orgPeopleFakes'

beforeEach(() => {
  for (const k of Object.keys(data)) delete data[k]
  for (const k of Object.keys(errors)) delete errors[k]
  for (const k of Object.keys(actions)) delete actions[k]
  data.getUserSettings = { role: 'ADMIN' }
})

describe('Organisation › People @SC-603 @SC-1935', () => {
  beforeEach(() => {
    data.getOrgPeople = {
      people: [
        row(person('me', 'Avery Chen', 'avery'), { orgRole: 'ADMIN', isMe: true }),
        row(dana),
        row(person('u2', 'Sam Ray', 'sam', 'left'), { orgRole: null, leftAt: new Date('2026-09-01') }),
      ],
      invitations: {
        waiting: [{
          id: 'i1', forWhom: 'Alex from design', role: 'ADMIN', invitedBy: person('me', 'Avery Chen', 'avery'),
          createdAt: new Date(), expiresAt: new Date(Date.now() + 3 * 86_400_000), state: 'waiting', usedBy: null, usedAt: null,
          projects: [{ id: 'p1', key: 'WEB', name: 'Website' }], hiddenProjectCount: 0,
        }],
        earlier: [],
      },
    }
  })

  it('lists waiting invitations first, with Revoke but no link to copy once it is no longer on screen', () => {
    at('/admin/people', <OrgPeoplePage />, '/admin/people')
    expect(screen.getByText('Alex from design')).toBeTruthy()
    expect(screen.getByText('Invited by Avery Chen · Expires in 3 days')).toBeTruthy()
    const waiting = within(screen.getByRole('region', { name: 'Invited, waiting' }))
    expect(waiting.getByText('Admin')).toBeTruthy()
    expect(waiting.getByText('Website')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Revoke' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
    expect(screen.getByText(/link is shown once/)).toBeTruthy()
  })

  it('offers the organisation roles Admin and Member for others, never for yourself (adr-0102)', () => {
    at('/admin/people', <OrgPeoplePage />, '/admin/people')
    const select = screen.getByLabelText('Organisation role of Dana Whitfield') as HTMLSelectElement
    expect(select.value).toBe('MEMBER')
    expect(Array.from(select.options).map(o => o.text)).toEqual(['Admin', 'Member'])
    expect(screen.queryByLabelText('Organisation role of Avery Chen')).toBeNull()
    fireEvent.change(select, { target: { value: 'ADMIN' } })
    expect(actions.updateUserRole).toHaveBeenCalledWith({ userId: 'u1', role: 'ADMIN' })
  })

  it('says a failed role change in the attention dialog with Try again, never in the browser\'s own alert', async () => {
    const browserAlert = vi.spyOn(window, 'alert').mockImplementation(() => undefined)
    action('updateUserRole').mockRejectedValueOnce(new Error('Could not reach HQ'))
    at('/admin/people', <OrgPeoplePage />, '/admin/people')
    fireEvent.change(screen.getByLabelText('Organisation role of Dana Whitfield'), { target: { value: 'ADMIN' } })
    expect(await screen.findByText('Could not reach HQ')).toBeTruthy()
    expect(browserAlert).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(actions.updateUserRole).toHaveBeenCalledTimes(2))
    browserAlert.mockRestore()
  })

  it('opens a person from anywhere on the row, while the role select stays its own target', () => {
    at('/admin/people', <OrgPeoplePage />, '/admin/people')
    const link = screen.getByRole('link', { name: 'Dana Whitfield' })
    expect(link.className).toContain('after:inset-0')
    const select = screen.getByLabelText('Organisation role of Dana Whitfield')
    expect(select.closest('div')!.className).toContain('z-10')
    expect(link.closest('li')!.contains(select)).toBe(true)
    expect(within(link.closest('li')!).getByText('2 projects')).toBeTruthy()
  })

  it('invites with the organisation role as two choices and the projects as chips', () => {
    data.getProjects = [{ id: 'p1', key: 'WEB', name: 'Website', personalOwnerId: null }]
    window.history.pushState({}, '', '/admin/people?invite=1')
    at('/admin/people', <OrgPeoplePage />, '/admin/people')
    window.history.pushState({}, '', '/')
    const roles = screen.getByRole('radiogroup', { name: 'Organisation role' })
    expect(within(roles).getAllByRole('radio').map(r => r.textContent)).toEqual([
      'AdminRuns the organisation: its people, agents, projects and settings', 'MemberWorks in their projects, as their role in each allows',
    ])
    expect(within(roles).getByRole('radio', { name: /^Member/ }).getAttribute('aria-checked')).toBe('true')
    fireEvent.change(screen.getByLabelText('Add a project'), { target: { value: 'p1' } })
    expect(screen.getByRole('button', { name: 'Remove Website' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create link' })).toBeTruthy()
  })

  it('puts people who left at the foot, and searches by name or handle', () => {
    at('/admin/people', <OrgPeoplePage />, '/admin/people')
    const left = screen.getByRole('region', { name: 'Left' })
    expect(within(left).getByText('Sam Ray')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search people'), { target: { value: '@dan' } })
    expect(screen.getByText('Dana Whitfield')).toBeTruthy()
    expect(screen.queryByText('Sam Ray')).toBeNull()
  })

  it('shows nothing of it to someone who is not an admin', () => {
    data.getUserSettings = { role: 'MEMBER' }
    at('/admin/people', <OrgPeoplePage />, '/admin/people')
    expect(screen.getByText('Admins only')).toBeTruthy()
    expect(screen.queryByText('Dana Whitfield')).toBeNull()
  })
})

describe('One person @SC-603', () => {
  it('shows the organisation role as two choices, the profile, and the projects with their roles, changed from the four', () => {
    data.getProjects = []
    data.getOrgPerson = {
      ...row(dana), timezone: null, privateProjectCount: 1, leftBy: null,
      projects: [{ id: 'p1', key: 'WEB', name: 'Website', accessLevel: 'OPEN', role: 'MEMBER', openTaskCount: 3 }],
    }
    at('/admin/people/u1', <OrgPersonPage />, '/admin/people/:userId')
    expect(screen.getByRole('heading', { name: 'Dana Whitfield' })).toBeTruthy()
    const roles = screen.getByRole('radiogroup', { name: 'Organisation role of Dana Whitfield' })
    expect(within(roles).getAllByRole('radio')).toHaveLength(2)
    fireEvent.click(within(roles).getByRole('radio', { name: /^Admin/ }))
    expect(actions.updateUserRole).toHaveBeenCalledWith({ userId: 'u1', role: 'ADMIN' })
    expect(screen.getByRole('region', { name: 'Profile' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Role of Dana Whitfield in Website: Member' }))
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(4)
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Admin/ }))
    expect(actions.setProjectMemberRole).toHaveBeenCalledWith({ projectId: 'p1', userId: 'u1', role: 'ADMIN' })
    expect(screen.getByText("On Dana's behalf: 3 open")).toBeTruthy()
    expect(screen.getByText(/and 1 private project you are not in/)).toBeTruthy()
  })

  it('never offers yourself a project to be added to, or a role above your own (adr-0232)', () => {
    data.getProjects = [{ id: 'p2', key: 'OPEN', name: 'Open one', personalOwnerId: null }]
    data.getOrgPerson = {
      ...row(person('me', 'Avery Chen', 'avery'), { orgRole: 'ADMIN', isMe: true }), timezone: null, privateProjectCount: 0, leftBy: null,
      projects: [{ id: 'p1', key: 'WEB', name: 'Website', accessLevel: 'OPEN', role: 'VIEWER', openTaskCount: 0 }],
    }
    at('/admin/people/me', <OrgPersonPage />, '/admin/people/:userId')
    expect(screen.queryByRole('button', { name: 'Add to a project' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Role of Avery Chen in Website: Viewer' }))
    expect(screen.getAllByRole('menuitemradio').map(r => (r as HTMLButtonElement).disabled)).toEqual([false, true, true, true])
  })
})

describe('The fleet admin role, shown and never changed here @SC-603', () => {
  const sam = person('me', 'Sam Rivera', 'sam')

  it('marks who holds it in the People list, and says where it is given', () => {
    data.getOrgPeople = {
      people: [row(sam, { orgRole: 'ADMIN', isMe: true, fleetAdmin: true, fleetAdminSince: new Date(2026, 9, 12) }), row(dana, { fleetAdmin: false })],
      invitations: { waiting: [], earlier: [] },
    }
    at('/admin/people', <OrgPeoplePage />, '/admin/people')
    expect(within(screen.getByText('Sam Rivera').closest('li')!).getByText('Fleet admin')).toBeTruthy()
    expect(within(screen.getByText('Dana Whitfield').closest('li')!).queryByText('Fleet admin')).toBeNull()
    expect(screen.getByText(/Fleet admin is given in the Fleet Console, not here\./)).toBeTruthy()
  })

  it('on a person\'s page, a holder reads Held since a date, with no control', () => {
    data.getProjects = []
    data.getOrgPerson = { ...row(sam, { orgRole: 'ADMIN', fleetAdmin: true, fleetAdminSince: new Date(2026, 9, 12) }), timezone: null, privateProjectCount: 0, leftBy: null, projects: [] }
    at('/admin/people/me', <OrgPersonPage />, '/admin/people/:userId')
    const section = within(screen.getByRole('region', { name: 'Fleet admin' }))
    expect(section.getByText('Held')).toBeTruthy()
    expect(section.getByText('Given in the Fleet Console. Held since 12 Oct.')).toBeTruthy()
    expect(section.queryByRole('button')).toBeNull()
    expect(section.queryByRole('radio')).toBeNull()
  })

  it('on a person\'s page, someone without it reads Not held, and who to ask', () => {
    data.getProjects = []
    data.getOrgPerson = { ...row(dana, { fleetAdmin: false }), timezone: null, privateProjectCount: 0, leftBy: null, projects: [] }
    at('/admin/people/u1', <OrgPersonPage />, '/admin/people/:userId')
    const section = within(screen.getByRole('region', { name: 'Fleet admin' }))
    expect(section.getByText('Not held')).toBeTruthy()
    expect(section.getByText('Given in the Fleet Console. Ask a fleet admin to give it.')).toBeTruthy()
    expect(section.queryByRole('link')).toBeNull()
  })
})
