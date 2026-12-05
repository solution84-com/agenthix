// @vitest-environment jsdom
/**
 * Organisation › Agents › Projects: a project open to the admin that they have not joined is named, and says so in
 * place of its narrowing, which is read inside the project; the projects they cannot see are counted, never named.
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const project = (id: string, name: string) => ({ id, name, key: id.toUpperCase(), accessLevel: 'OPEN' })
const VIEW = {
  agent: { id: 'a1' },
  assignments: [
    { project: project('mine', 'Website'), assignedAt: new Date(), member: true, narrowing: null },
    { project: project('open', 'Payroll'), assignedAt: new Date(), member: false, narrowing: null },
  ],
  privateProjects: 2,
  personalSpaces: 0,
  assignable: [],
}
vi.mock('wasp/client/operations', () => ({
  useQuery: (query: string) => ({ data: query === 'getAgentAssignments' ? VIEW : undefined, isLoading: false, dataUpdatedAt: 0, refetch: () => {} }),
  useAction: () => vi.fn(),
  getAgentAssignments: 'getAgentAssignments', addAgentToProject: 'addAgentToProject',
}))

import { ManageProjects } from '../ManageProjects'

afterEach(cleanup)

const rowOf = (name: string) => screen.getByRole('link', { name }).parentElement!

describe('Organisation › Agents › Projects', () => {
  it("says a project they have not joined is not theirs to read, rather than that it keeps the agent's own settings", () => {
    render(<MemoryRouter><ManageProjects agentId="a1" usage={undefined} /></MemoryRouter>)
    expect(within(rowOf('Website')).getByText('Its own settings')).toBeTruthy()
    expect(within(rowOf('Payroll')).getByText('You are not a member')).toBeTruthy()
    expect(within(rowOf('Payroll')).queryByText('Its own settings')).toBeNull()
    expect(screen.getByText('2 private projects')).toBeTruthy()
  })
})
