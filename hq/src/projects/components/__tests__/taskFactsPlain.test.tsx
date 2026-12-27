// @vitest-environment jsdom
/** A task's details for who may not change them (tasks.md T3, T5a; access.md A7): plain text, nothing empty, nothing of the work. */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))
vi.mock('wasp/client/operations', () => new Proxy({ useQuery: () => ({ data: undefined, refetch: vi.fn() }), useAction: () => vi.fn() }, {
  get: (target, name) => (name in target ? target[name as keyof typeof target] : String(name)),
  has: () => true,
}))
vi.mock('../../../people/PersonProfileCard', () => ({ PersonProfileTrigger: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }))
vi.mock('../TaskWorkspaceField', () => ({ TaskCodeWorkspaceFact: () => <p>Code workspace</p> }))
vi.mock('../../../models-settings/components/TaskModelField', () => ({ TaskModelField: () => <p>Model picker</p> }))

import { TaskFactsPanel } from '../TaskFactsPanel'
import { taskRights } from '../../../shared/hooks/useTaskRights'

const PROJECT = { id: 'p1', name: 'Fernhill Mobile' }
const task = (over: Record<string, unknown> = {}) => ({
  id: 't1', projectId: 'p1', title: 'Pay in three', priority: 'MEDIUM', assignedAgentId: 'a1', assignedAgent: { name: 'Juniper' },
  modelChoice: 'anthropic/a-model', scheduleAt: '2027-01-04T09:00:00Z', planFinish: null, parent: null, milestone: null, ...over,
})
const PLACE = { type: { id: 'ty', name: 'Epic' }, column: { id: 'c', name: 'In progress' }, typeChoices: [], columnChoices: [], setType: vi.fn(), setColumn: vi.fn() }
const draw = (role: 'VIEWER' | 'PLANNER', t = task()) => render(
  <MemoryRouter>
    <TaskFactsPanel
      detail={{ task: t, agents: [], patch: vi.fn(), refetchTask: vi.fn() } as never} place={PLACE as never} change={vi.fn()}
      rights={taskRights({ isMember: true, myRole: role })} seesWork={false} project={PROJECT} onRunAt={vi.fn()}
    />
  </MemoryRouter>,
)
const group = (name: string) => screen.getByRole('region', { name })

afterEach(cleanup)

describe("a task's details for who may not change them @T5a @SC-2491", () => {
  it.each(['VIEWER', 'PLANNER'] as const)('a %s reads the agent by name, and never its model, start time or workspace', (role) => {
    draw(role)
    expect(within(group('Who')).getByText('Juniper')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Agent|Assign/ })).toBeNull()
    for (const work of ['Model picker', 'Starts', 'Code workspace', 'a-model']) expect(screen.queryByText(work)).toBeNull()
  })

  it('with no agent, Who has nothing in it', () => {
    draw('PLANNER', task({ assignedAgentId: null, assignedAgent: null }))
    expect(within(group('Who')).queryByText('Agent')).toBeNull()
  })

  it('a connected agent is shown by its name and whose it is, and a start time its task still has may only be cleared', () => {
    const clear = { id: 't1', assignedAgentId: null, assignedAgent: null, connectedAgent: { userId: 'u1', name: 'Priya', via: 'Claude Code' } }
    render(
      <MemoryRouter>
        <TaskFactsPanel
          detail={{ task: task(clear), agents: [], patch: vi.fn(), refetchTask: vi.fn() } as never} place={PLACE as never} change={vi.fn()}
          rights={taskRights({ isMember: true, myRole: 'MEMBER' })} seesWork project={PROJECT} onRunAt={vi.fn()}
        />
      </MemoryRouter>,
    )
    expect(within(group('Who')).getByRole('button', { name: 'Agent: Claude Code, for Priya' })).toBeTruthy()
    expect(within(group('When')).getByText('A connected agent isn’t started from here.')).toBeTruthy()
    expect(within(group('When')).getByRole('button', { name: /Clear/ })).toBeTruthy()
  })

  it('a Viewer reads the plan as text, with no control, and nothing for a date it has none of', () => {
    draw('VIEWER')
    expect(screen.queryAllByRole('combobox')).toEqual([])
    expect(within(group('Plan')).getByText('Epic')).toBeTruthy()
    expect(within(group('Plan')).getByText('In progress')).toBeTruthy()
    expect(within(group('About')).getByText('Medium')).toBeTruthy()
    expect(within(group('When')).queryByText('Due')).toBeNull()
  })
})
