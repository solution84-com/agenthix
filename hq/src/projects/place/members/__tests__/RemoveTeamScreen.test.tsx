// @vitest-environment jsdom
/** Remove team: a failed read of anything it asks from says so with Try again, not "Loading…" for ever or a question left out. */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'

type Read = { data?: unknown; error?: unknown }
const h = vi.hoisted(() => ({ reads: {} as Record<string, Read>, tried: [] as string[] }))
vi.mock('wasp/client/operations', () => ({
  getProjectTeams: 'getProjectTeams', getProjectAgents: 'getProjectAgents', getProjectPeople: 'getProjectPeople', removeTeamFromProject: 'removeTeamFromProject',
  useQuery: (op: string) => ({ data: undefined, isLoading: false, error: null, dataUpdatedAt: Date.now(), refetch: () => h.tried.push(op), ...h.reads[op] }),
  useAction: () => vi.fn(),
}))

import { RemoveTeamScreen } from '../RemoveTeamScreen'

const down = new TypeError('Failed to fetch')
const agent = { isDefault: true, agent: { id: 'a1', name: 'Kernel' } }
beforeEach(() => {
  cleanup()
  h.tried = []
  h.reads = {
    getProjectTeams: { data: { teams: [{ id: 't1', name: 'Design' }], people: [], agents: [{ agentId: 'a1', teamIds: ['t1'], direct: false }] } },
    getProjectPeople: { data: { people: [] } },
    getProjectAgents: { data: { agents: [agent] } },
  }
})
const show = () => render(<RemoveTeamScreen projectId="p1" teamId="t1" onCancel={vi.fn()} onDone={vi.fn()} />)

describe('Remove team when what it asks from cannot be read @SC-1935 @SC-1929', () => {
  it.each([
    ['getProjectTeams', 'The team'],
    ['getProjectPeople', "The project's people"],
    ['getProjectAgents', "The project's agents"],
  ])('%s: shows the failure with Try again in place of the form', (op, what) => {
    h.reads[op] = { error: down }
    show()
    expect(screen.getByText(`${what} could not be read`)).toBeTruthy()
    expect(screen.queryByText('Loading…')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove team' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.tried).toEqual([op])
  })

  it('waits for the agents, and then asks for a new default when it leaves with them', () => {
    h.reads.getProjectAgents = {}
    show()
    expect(screen.getByText('Loading…')).toBeTruthy()
    cleanup()
    h.reads.getProjectAgents = { data: { agents: [agent] } }
    show()
    expect(screen.getByLabelText(/default agent leaves with them/)).toBeTruthy()
  })
})
