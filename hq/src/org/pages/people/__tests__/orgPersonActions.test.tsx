// @vitest-environment jsdom
// A person's page in Organisation › People, continued from orgPeoplePages.test.tsx: Reset password and where they came
// in from, Remove from the organisation, and Erase their data.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react'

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
import { RemovePersonPage } from '../RemovePersonPage'
import { OrgPersonPage } from '../OrgPersonPage'
import { ErasePersonDialog } from '../ErasePersonDialog'
import { data, errors, actions, action, person, dana, row, at } from './orgPeopleFakes'

beforeEach(() => {
  for (const k of Object.keys(data)) delete data[k]
  for (const k of Object.keys(errors)) delete errors[k]
  for (const k of Object.keys(actions)) delete actions[k]
  data.getUserSettings = { role: 'ADMIN' }
})

describe('Reset password and where a person came in from @SC-605 @SC-716', () => {
  const view = (extra = {}) => ({
    ...row(dana), timezone: null, privateProjectCount: 0, leftBy: null, invitedBy: null, invitedFromHqMachine: false, projects: [], ...extra,
  })

  it("says an admin invited from HQ's machine came in that way", () => {
    data.getProjects = []
    data.getOrgPerson = view({ invitedFromHqMachine: true })
    at('/admin/people/u1', <OrgPersonPage />, '/admin/people/:userId')
    expect(screen.getByText(/invited from HQ's machine/)).toBeTruthy()
  })

  it('makes a one-time link only when asked, and shows it with a warning when the address works only here', async () => {
    data.getProjects = []
    data.getOrgPerson = view()
    action('createPasswordResetLink').mockResolvedValue({ link: 'http://localhost:4100/reset-password/abc', expiresAt: new Date(), addressWorksOnlyHere: true })
    at('/admin/people/u1', <OrgPersonPage />, '/admin/people/:userId')
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reset password' }))
    expect(actions.createPasswordResetLink).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Make link' }))
    await waitFor(() => expect(actions.createPasswordResetLink).toHaveBeenCalledWith({ userId: 'u1' }))
    expect(await screen.findByText('http://localhost:4100/reset-password/abc')).toBeTruthy()
    expect(screen.getByText(/works only on this computer/)).toBeTruthy()
  })

  it('offers no reset for yourself', () => {
    data.getProjects = []
    data.getOrgPerson = view({ isMe: true })
    at('/admin/people/u1', <OrgPersonPage />, '/admin/people/:userId')
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
  })

  it('copies the link HQ made, not one built from the browser address', async () => {
    data.getProjects = [{ id: 'p1', key: 'WEB', name: 'Website', personalOwnerId: null }]
    data.getOrgPeople = { people: [row(dana)], invitations: { waiting: [], earlier: [] } }
    action('createInvite').mockResolvedValue({ id: 'i9', token: 't', link: 'https://hq.acme.example/invite/t', addressWorksOnlyHere: false })
    window.history.pushState({}, '', '/admin/people?invite=1')
    at('/admin/people', <OrgPeoplePage />, '/admin/people')
    window.history.pushState({}, '', '/')
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }))
    expect(await screen.findByText('https://hq.acme.example/invite/t')).toBeTruthy()
    expect(screen.queryByText(/works only on this computer/)).toBeNull()
  })
})

describe('Remove from the organisation @SC-610', () => {
  beforeEach(() => {
    data.getOrgPerson = {
      ...row(dana), timezone: null, privateProjectCount: 1,
      projects: [
        { id: 'p1', key: 'WEB', name: 'Website', accessLevel: 'OPEN', role: 'MEMBER', openTaskCount: 2 },
        { id: 'p2', key: 'API', name: 'Api', accessLevel: 'OPEN', role: 'MEMBER', openTaskCount: 0 },
      ],
    }
    data.getProjectMembers = [
      { userId: 'u1', role: 'MEMBER', username: 'Dana Whitfield', person: dana, joinedAt: new Date() },
      { userId: 'u3', role: 'ADMIN', username: 'Kim Ito', person: person('u3', 'Kim Ito', 'kim'), joinedAt: new Date() },
    ]
    data.getRemovalHandovers = { lastAdminOf: [] }
  })

  it('says what happens, and waits for a choice in every project with open tasks', async () => {
    at('/admin/people/u1/remove', <RemovePersonPage />, '/admin/people/:userId/remove')
    expect(screen.getByText(/Sign-in ends, on every device/)).toBeTruthy()
    expect(screen.getByText(/private conversations and personal files stay private/)).toBeTruthy()
    expect(screen.getByText(/1 private project you are not in/)).toBeTruthy()
    const remove = screen.getByRole('button', { name: 'Remove Dana Whitfield' }) as HTMLButtonElement
    expect(remove.getAttribute('aria-disabled')).toBe('true')

    const choice = screen.getByLabelText('Open tasks in Website') as HTMLSelectElement
    expect((choice.value)).toBe('')
    expect(Array.from(choice.options).map(o => o.text)).toEqual(['Choose…', 'Done on behalf of Kim Ito', 'Leave them waiting'])
    fireEvent.change(choice, { target: { value: 'u3' } })
    // The refused button is wrapped in its tooltip; once the choices are made it is the plain button.
    const ready = screen.getByRole('button', { name: 'Remove Dana Whitfield' })
    expect(ready.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(ready)
    await waitFor(() => expect(actions.removePerson).toHaveBeenCalledWith({
      userId: 'u1', openTasks: [{ projectId: 'p1', destination: { kind: 'person', userId: 'u3' } }],
    }))
  })

  it('lists the projects they are the last admin of by name, says the org admin becomes each one\'s admin, and offers no choice (spaces S9d, N21b) @SR14', async () => {
    data.getOrgPerson = { ...(data.getOrgPerson as object), projects: [] }
    data.getRemovalHandovers = { lastAdminOf: [
      { id: 'p3', key: 'AUD', name: '2027 audit' },
      { id: 'p4', key: 'OPS', name: 'Finance operations' },
    ] }
    at('/admin/people/u1/remove', <RemovePersonPage />, '/admin/people/:userId/remove')
    expect(screen.getByText(/last admin of 2 projects/)).toBeTruthy()
    expect(screen.getByText('2027 audit')).toBeTruthy()
    expect(screen.getByText('Finance operations')).toBeTruthy()
    expect(screen.getByText(/You become the admin of each one, and its members are told/)).toBeTruthy()
    expect(screen.queryByLabelText(/Next admin of/)).toBeNull()

    const ready = screen.getByRole('button', { name: 'Remove Dana Whitfield' })
    expect(ready.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(ready)
    await waitFor(() => expect(actions.removePerson).toHaveBeenCalledWith({ userId: 'u1', openTasks: [] }))
  })

  it('names the spaces they are the only admin of, and says each is left with no admin for an org admin to appoint one (spaces S8)', () => {
    data.getRemovalHandovers = { lastAdminOf: [], lastAdminOfSpaces: [{ id: 's1', key: 'finance', name: 'Finance' }] }
    at('/admin/people/u1/remove', <RemovePersonPage />, '/admin/people/:userId/remove')
    const spaces = screen.getByRole('region', { name: 'Spaces left with no admin' })
    expect(within(spaces).getByText('Dana is the only admin of Finance; it will have no admin, so appoint one in its Settings.')).toBeTruthy()
    cleanup()
    data.getRemovalHandovers = { lastAdminOf: [], lastAdminOfSpaces: [{ id: 's1', key: 'finance', name: 'Finance' }, { id: 's2', key: 'legal', name: 'Legal' }] }
    at('/admin/people/u1/remove', <RemovePersonPage />, '/admin/people/:userId/remove')
    expect(screen.getByText('Dana is the only admin of Finance and Legal; each will have no admin, so appoint one in its Settings.')).toBeTruthy()
  })

  it('says nothing of spaces when they are no space\'s only admin', () => {
    at('/admin/people/u1/remove', <RemovePersonPage />, '/admin/people/:userId/remove')
    expect(screen.queryByRole('region', { name: 'Spaces left with no admin' })).toBeNull()
  })

  it('when the projects they run could not be read, says so under a heading that states no count (usability round 1)', () => {
    delete data.getRemovalHandovers
    errors.getRemovalHandovers = new Error('network')
    at('/admin/people/u1/remove', <RemovePersonPage />, '/admin/people/:userId/remove')
    expect(screen.getByText('The projects and spaces they run could not be read')).toBeTruthy()
    const heading = screen.getByRole('region', { name: 'Next admins' }).querySelector('h2, h3')
    expect(heading?.textContent).toBe('Next admin')
    expect(screen.queryByText(/last admin of 0 projects/)).toBeNull()
  })

  it('when Remove fails, says so with Try again, which presses it again', async () => {
    data.getOrgPerson = { ...(data.getOrgPerson as object), projects: [] }
    actions.removePerson = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValue({ ok: true })
    at('/admin/people/u1/remove', <RemovePersonPage />, '/admin/people/:userId/remove')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Dana Whitfield' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(actions.removePerson).toHaveBeenCalledTimes(2))
  })

  it('a final refusal of Remove offers no Try again', async () => {
    data.getOrgPerson = { ...(data.getOrgPerson as object), projects: [] }
    actions.removePerson = vi.fn().mockRejectedValue(Object.assign(new Error('Dana has already left.'), { statusCode: 409 }))
    at('/admin/people/u1/remove', <RemovePersonPage />, '/admin/people/:userId/remove')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Dana Whitfield' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it("offers a closed project's open tasks only waiting, asking nothing (spaces spec S18)", async () => {
    data.getOrgPerson = {
      ...(data.getOrgPerson as object),
      projects: [{ id: 'p5', key: 'OLD', name: '2025 audit', accessLevel: 'OPEN', role: 'MEMBER', openTaskCount: 3, closed: true }],
    }
    at('/admin/people/u1/remove', <RemovePersonPage />, '/admin/people/:userId/remove')
    expect(screen.queryByLabelText('Open tasks in 2025 audit')).toBeNull()
    expect(screen.getByText('Closed: they wait until it is reopened')).toBeTruthy()
    const ready = screen.getByRole('button', { name: 'Remove Dana Whitfield' })
    expect(ready.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(ready)
    await waitFor(() => expect(actions.removePerson).toHaveBeenCalledWith({
      userId: 'u1', openTasks: [{ projectId: 'p5', destination: { kind: 'wait' } }],
    }))
  })
})

describe('Erase their data @SC-610', () => {
  it('needs their name typed, and says what goes and what stays', async () => {
    const onClose = vi.fn()
    render(<ErasePersonDialog person={dana} open onClose={onClose} />)
    expect(screen.getByText(/Former member/)).toBeTruthy()
    expect(screen.getByText('This cannot be undone.')).toBeTruthy()
    const erase = screen.getByRole('button', { name: 'Erase their data' }) as HTMLButtonElement
    expect(erase.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/Type Dana Whitfield to confirm/), { target: { value: 'dana whitfield' } })
    expect(erase.disabled).toBe(false)
    fireEvent.click(erase)
    await waitFor(() => expect(actions.erasePerson).toHaveBeenCalledWith({ userId: 'u1', confirm: 'dana whitfield' }))
  })

  it('says how many other personal projects it deletes', () => {
    data.getErasedProjectCount = { count: 3 }
    render(<ErasePersonDialog person={dana} open onClose={vi.fn()} />)
    expect(screen.getByText(/3 other personal projects they made, with their conversations, tasks and files/)).toBeTruthy()
    delete data.getErasedProjectCount
  })

  it('says before and after which machines keep older copies @SC-2681', async () => {
    const [line, onClose] = ["Older copies of their projects' files stay on office-2.", vi.fn()]
    data.getFilesThatStay = [line]
    action('erasePerson').mockResolvedValueOnce({ ok: true, stays: [line] })
    render(<ErasePersonDialog person={dana} open onClose={onClose} />)
    expect(screen.getByText(line)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Type Dana Whitfield to confirm/), { target: { value: 'dana whitfield' } })
    fireEvent.click(screen.getByRole('button', { name: 'Erase their data' }))
    expect(await screen.findByText('Their data is erased')).toBeTruthy()
    expect(screen.getByText(line)).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    delete data.getFilesThatStay
  })

  it('adds no line when they made none', () => {
    data.getErasedProjectCount = { count: 0 }
    render(<ErasePersonDialog person={dana} open onClose={vi.fn()} />)
    expect(screen.queryByText(/other personal project/)).toBeNull()
    delete data.getErasedProjectCount
  })
})
