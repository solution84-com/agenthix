// @vitest-environment jsdom
/** A project's Tasks as each role has it (tasks.md T22; access.md): who plans changes the order and ticked tasks; the agent and *Talk about tasks* are the work's. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
// dnd-kit would load the ui's own copy of React here; side by side, only what is drawn matters.
const uiDndCore = vi.hoisted(() => require('node:module').createRequire(require.resolve('@agenthix/ui/board')).resolve('@dnd-kit/core'))
vi.mock(uiDndCore, () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <>{children}</>, PointerSensor: class {}, KeyboardSensor: class {}, useSensor: () => ({}), useSensors: () => [],
  useDraggable: () => ({ attributes: {}, listeners: {}, setNodeRef: () => {}, setActivatorNodeRef: () => {}, transform: null, isDragging: false }),
  useDroppable: () => ({ isOver: false, setNodeRef: () => {} }),
}))

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown>, talk: vi.fn(), ownTalk: [] as boolean[] }))
vi.mock('../../components/RoleLine', () => ({ PageRoleLine: ({ when }: { when: boolean }) => (when ? <p role="note">The line says why</p> : null) }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))
vi.mock('wasp/client/operations', () => new Proxy({
  useQuery: (op: string) => ({ data: h.data[op], error: null, isLoading: false, dataUpdatedAt: 0, refetch: vi.fn() }),
  useAction: () => vi.fn().mockResolvedValue(undefined),
}, { get: (t: Record<string, unknown>, k: string) => t[k] ?? k, has: () => true }))
vi.mock('../../../dock/DockContext', () => ({ useDock: () => ({ startNew: h.talk }) }))
vi.mock('../../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))
vi.mock('../../../places/placeCrumb', () => ({ usePlaceOwnTalk: (own: boolean) => { h.ownTalk.push(own) }, usePlaceTopBarAdd: () => false }))
vi.mock('../../../shared/layouts/phoneActions', () => ({ usePhoneActions: () => false, usePhoneSelection: () => {} }))

import { ProjectTaskList } from '../ProjectTaskList'

const row = {
  id: 't1', key: 'WEB-2', number: 2, title: 'Write the copy', priority: 'MEDIUM', state: 'BACKLOG', executionState: null, type: { name: 'Task', icon: 'task', kind: 'TASK' },
  column: { id: 'c', name: 'Backlog' }, project: { id: 'p', key: 'WEB', name: 'Website' }, agent: null, runDetail: null, parent: null, sprint: null, due: null, late: false,
  fields: {}, updatedAt: '2026-12-01T10:00:00Z', createdAt: '2026-12-01T10:00:00Z', progress: null,
}
const page = (rows: unknown[]) => ({
  rows, hasMore: false, total: rows.length, counts: { all: rows.length, backlog: rows.length, todo: 0, inProgress: 0, done: 0, late: 0, noAgent: 0 },
  options: { types: [], statuses: [], parents: [], sprints: [], agents: [], projects: [], fields: [] },
})
const as = (myRole: string, rows: unknown[] = [row]) => {
  h.data = { getProjects: [{ id: 'p', isMember: true, myRole }], getTaskList: page(rows), getAgents: [], getProjectSprints: { current: null, upcoming: [], past: [] } }
  render(<MemoryRouter><ProjectTaskList project={{ id: 'p', key: 'WEB', name: 'Website', seesWork: myRole === 'MEMBER' }} initialCard="backlog" onOpen={vi.fn()} onOpenRun={vi.fn()} /></MemoryRouter>)
}

beforeEach(() => { h.ownTalk = []; window.localStorage.clear() })
afterEach(cleanup)

describe('a project’s Tasks, by role @SC-2459', () => {
  it('a Member ticks, orders, adds, talks and chooses an agent', () => {
    as('MEMBER')
    expect(screen.getByRole('button', { name: 'Talk about tasks' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Move WEB-2 in the order' })).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox'))
    expect((within(screen.getByRole('toolbar', { name: '1 selected' })).getByRole('button', { name: 'Assign agent…' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('starts without a Parent column; Fields adds it, and a choice stored before keeps its own', () => {
    const named = { ...row, parent: { name: 'Pay in three' } }
    const headings = () => within(screen.getByTestId('list-header')).getAllByText(/./).map(e => e.textContent)
    as('MEMBER', [named])
    expect(headings()).toEqual(['Task', 'Status', 'Agent', 'Due'])
    expect(screen.queryByText('Pay in three')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Fields' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Parent' }))
    expect(headings()).toEqual(['Task', 'Status', 'Parent', 'Agent', 'Due'])
    cleanup()
    as('MEMBER', [named])
    expect(headings()).toEqual(['Task', 'Status', 'Parent', 'Agent', 'Due'])
  })

  it('has no Owner column until Fields adds it, between Status and Agent, and then remembers it @SC-2672', () => {
    const owned = { ...row, owner: { userId: 'u2', name: 'Sam Okafor' } }
    const headings = () => within(screen.getByTestId('list-header')).getAllByText(/./).map(e => e.textContent)
    as('MEMBER', [owned])
    expect(headings()).not.toContain('Owner')
    expect(screen.queryByText('Sam Okafor')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Fields' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Owner' }))
    expect(headings()).toEqual(['Task', 'Status', 'Owner', 'Agent', 'Due'])
    expect(screen.getAllByText('Sam Okafor').length).toBeGreaterThan(0)
    // A narrow line has no headings, so it says that this is the owner.
    expect(within(screen.getByTestId('line-narrow')).getByTestId('owner').textContent).toContain('Owner')
    cleanup()
    as('VIEWER', [owned])
    expect(headings()).toEqual(['Task', 'Status', 'Owner', 'Agent', 'Due'])
  })

  it('a Planner does all of it but talk, and choose an agent, which is left out and said once @T5b @SC-2492', () => {
    as('PLANNER')
    expect(screen.queryByRole('button', { name: 'Talk about tasks' })).toBeNull()
    expect(h.ownTalk.at(-1)).toBe(false)
    expect(screen.getByRole('button', { name: 'Move WEB-2 in the order' })).toBeTruthy()
    expect((screen.getByRole('button', { name: 'New task' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByRole('checkbox'))
    const bar = within(screen.getByRole('toolbar', { name: '1 selected' }))
    expect((bar.getByRole('button', { name: 'Set parent…' }) as HTMLButtonElement).disabled).toBe(false)
    expect(bar.queryByRole('button', { name: 'Assign agent…' })).toBeNull()
    expect(screen.getByRole('note')).toBeTruthy()
  })

  it('a Viewer looks: nothing to tick or drag, no New task, the line instead, no Talk, not even where there is nothing yet @T5b @SC-2492', () => {
    as('VIEWER')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button', { name: /in the order/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'New task' })).toBeNull()
    expect(screen.getByRole('note')).toBeTruthy()
    cleanup()
    as('VIEWER', [])
    expect(screen.getByText('Nobody has made a task in this project yet.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Talk about tasks' })).toBeNull()
  })
})
