// @vitest-environment jsdom
/** Who to ask for the work, in place of Join (adr-0232): said to who wasn't added, and to an organisation admin without it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const h = vi.hoisted(() => ({ members: undefined as unknown, role: 'MEMBER' }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string, _args: unknown, o?: { enabled?: boolean }) => ({ data: o?.enabled === false ? undefined : op === 'getProjectMembers' ? h.members : { role: h.role } }),
  useAction: () => vi.fn(), getProjectMembers: 'getProjectMembers', getUserSettings: 'getUserSettings', takeOverProject: 'takeOverProject',
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))

import { NotAddedLine } from '../NotAddedLine'

const member = (userId: string, name: string, role: string, state = 'active') => ({ userId, role, person: { name, state } })
const show = (project: object = {}) => render(<MemoryRouter><NotAddedLine project={{ id: 'p1', name: 'Web', seesWork: false, ...project }} /></MemoryRouter>)
const line = () => screen.queryByTestId('not-added')?.textContent ?? null

beforeEach(() => { h.role = 'MEMBER'; h.members = [member('a', 'Ada', 'ADMIN'), member('b', 'Ben', 'ADMIN'), member('c', 'Cleo', 'ADMIN', 'left'), member('d', 'Dee', 'MEMBER')] })
afterEach(cleanup)

describe('someone who sees the tasks and was not added @SC-2407', () => {
  it('is told whom to ask, whose names open in place', () => {
    show()
    expect(line()).toBe('You can see its tasks. To do the work, ask one of its admins to add you.')
    const link = screen.getByRole('button', { name: 'one of its admins' })
    fireEvent.click(link)
    expect(link.getAttribute('aria-expanded')).toBe('true')
    expect(line()).toContain('Its admins are Ada and Ben.')
  })
  it('is sent to an organisation admin where it has no admin', () => {
    h.members = [member('d', 'Dee', 'MEMBER')]
    show()
    expect(line()).toBe('You can see its tasks. To do the work, ask an organisation admin to add you.')
  })
  it('is told nothing while it is closed: nobody is added then', () => {
    show({ closedAt: new Date() })
    expect(line()).toBeNull()
  })
})

describe('someone who was added @SC-2407', () => {
  it('as a Viewer or a Planner is told nothing: that is what they were given', () => {
    h.members = [member('me', 'Me', 'PLANNER')]
    show()
    expect(line()).toBeNull()
  })
  it('as a Member is told nothing, and the members are not asked for', () => {
    show({ seesWork: true })
    expect(line()).toBeNull()
  })
})

describe('an organisation admin without the work @SC-2407', () => {
  it('is offered taking it over, never adding themselves', () => {
    h.role = 'ADMIN'
    show()
    expect(line()).toBe('You can see its tasks. To do the work, ask one of its admins to add you, or take it over.')
    fireEvent.click(screen.getByRole('button', { name: 'take it over' }))
    expect(screen.getByRole('dialog', { name: 'Take over Web?' })).toBeTruthy()
  })
  it('is offered it as its Viewer too', () => {
    h.role = 'ADMIN'
    h.members = [member('a', 'Ada', 'ADMIN'), member('me', 'Me', 'VIEWER')]
    show()
    expect(line()).toBe('You have its tasks. To do the work, ask one of its admins to make you a Member, or take it over.')
  })
})
