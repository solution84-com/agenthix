// @vitest-environment jsdom
/** What New task says when a choice it offers could not be read, which would else be left out of the task in silence. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ away: '', tried: [] as string[] }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/operations', () => ({
  getProjectMembers: 'getProjectMembers', getTaskTypes: 'getTaskTypes', getProjectSprints: 'getProjectSprints', getCustomFields: 'getCustomFields',
  useQuery: (q: string) => ({ data: undefined, error: q === h.away ? new TypeError('Failed to fetch') : null, refetch: () => h.tried.push(q) }),
}))
vi.mock('../../../shared/hooks/useTaskRights', () => ({ useTaskRights: () => ({}) }))
vi.mock('../../../models-settings/components/TaskModelField', () => ({ TaskModelField: () => null }))
vi.mock('../../hooks/useProjectAgents', () => ({ useProjectAgents: () => [] }))
vi.mock('../../components/TaskWorkspaceField', () => ({ TaskWorkspaceField: () => null }))
vi.mock('../../pages/NewTaskInMenu', () => ({ usePlacesFor: () => [], useNewTaskPlaces: () => [] }))
vi.mock('../useNewTaskActions', () => ({ useNewTaskActions: () => ({}) }))
vi.mock('../NewTaskForm', () => ({ NewTaskForm: () => <p>the form</p> }))

import { NewTaskIn } from '../NewTaskIn'

beforeEach(() => { h.away = ''; h.tried = [] })
afterEach(cleanup)
const show = () => render(<NewTaskIn project={{ id: 'p1', key: 'WEB', name: 'Website' } as never} defaults={{} as never} onCreated={vi.fn()} onCancel={vi.fn()} />)

it.each([['getProjectSprints', 'The project’s sprints'], ['getCustomFields', 'The project’s fields'], ['getTaskTypes', 'The project’s types']])('says that %s failed, with Try again @SC-1929', (query, what) => {
  h.away = query
  show()
  expect(screen.getByRole('status').textContent).toContain(`${what} could not be read`)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(h.tried).toEqual([query])
  expect(screen.getByText('the form')).toBeTruthy()
})

it('says nothing while all are read @SC-1929', () => {
  show()
  expect(screen.queryByRole('status')).toBeNull()
})
