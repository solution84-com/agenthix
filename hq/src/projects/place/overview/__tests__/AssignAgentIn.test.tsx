// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ project: {} as object, refetch: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  getAgents: 'agents', getProject: 'project',
  useQuery: (op: string) => (op === 'agents' ? { data: [{ id: 'a', name: 'Wren', handle: 'wren' }, { id: 'b', name: 'Other', handle: 'other' }], error: null, refetch: vi.fn() } : { data: undefined, error: null, refetch: h.refetch, ...h.project }),
}))
vi.mock('../../../agents/avatarOf', () => ({ avatarOf: () => null }))

import { AssignAgentIn } from '../AssignAgentIn'

afterEach(cleanup)
const press = () => {
  render(<AssignAgentIn projectId="p" title="Book it" busy={false} onAssign={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Assign an agent to Book it' }))
}

it('offers the project’s own agents @SC-2662', () => {
  h.project = { data: { agents: [{ agent: { id: 'a' } }] } }
  press()
  expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Wren'])
})

it('never says there is no agent when they could not be read @SC-2662', () => {
  h.project = { error: new Error('network') }
  press()
  expect(screen.getByText(/The project’s agents could not be read/)).toBeTruthy()
  expect(screen.queryByText(/No agent is in this project/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(h.refetch).toHaveBeenCalled()
})
