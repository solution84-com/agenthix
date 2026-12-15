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

describe('a project’s Tasks, by role', () => {
  it('a Member ticks, orders, adds, talks and chooses an agent', () => {
    as('MEMBER')
    expect(screen.getByRole('button', { name: 'Talk about tasks' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Move WEB-2 in the order' })).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox'))
    expect((within(screen.getByRole('toolbar', { name: '1 selected' })).getByRole('button', { name: 'Assign agent…' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('a Planner does all of it but talk, and choose an agent, greyed with why', () => {
    as('PLANNER')
    expect(screen.queryByRole('button', { name: 'Talk about tasks' })).toBeNull()
    expect(h.ownTalk.at(-1)).toBe(false)
    expect(screen.getByRole('button', { name: 'Move WEB-2 in the order' })).toBeTruthy()
    expect((screen.getByRole('button', { name: 'New task' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByRole('checkbox'))
    const bar = within(screen.getByRole('toolbar', { name: '1 selected' }))
    expect((bar.getByRole('button', { name: 'Set parent…' }) as HTMLButtonElement).disabled).toBe(false)
    const assign = bar.getByRole('button', { name: 'Assign agent…' }) as HTMLButtonElement
    expect([assign.disabled, assign.title]).toEqual([true, 'Members choose the agent'])
  })

  it('a Viewer looks: nothing to tick or drag, New task greyed with why, no Talk, not even where there is nothing yet', () => {
    as('VIEWER')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button', { name: /in the order/ })).toBeNull()
    expect((screen.getByRole('button', { name: 'New task' }) as HTMLButtonElement).title).toBe('Planners and members change it')
    cleanup()
    as('VIEWER', [])
    expect(screen.getByText('Nobody has made a task in this project yet.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Talk about tasks' })).toBeNull()
  })
})
