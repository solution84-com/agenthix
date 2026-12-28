// @vitest-environment jsdom
/** A task's Progress and its subtasks (tasks.md T6, T7; access.md A14, A16): what each row says, what is out of sight, and who takes off what. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const h = vi.hoisted(() => ({ takeOff: vi.fn(), added: undefined as unknown, error: null as unknown }))
vi.mock('wasp/client/operations', () => ({
  useQuery: () => ({ data: h.added, error: h.error, dataUpdatedAt: 0, refetch: vi.fn() }), useAction: (a: unknown) => a,
  getSubtasksOutOfSight: 'getSubtasksOutOfSight', takeOffSubtask: h.takeOff, getMilestoneOutOfSight: 'getMilestoneOutOfSight', takeOffMilestone: vi.fn(),
}))

vi.mock('../task/QuickAdd', () => ({ QuickAdd: () => <button>Add a subtask</button> }))

import type { SubtaskRow, TaskSubtasks } from '../../subtasks'
import { Subtasks } from '../task/Subtasks'

const WEB = { id: 'p1', key: 'WEB', name: 'Website' }, APP = { id: 'p2', key: 'APP', name: 'Mobile app' }
const row = (over: Partial<SubtaskRow> = {}): SubtaskRow => ({
  id: 's1', key: 'WEB-2', title: 'Write the prices', type: { name: 'Task', kind: 'TASK' }, status: 'To do', state: 'TODO', project: WEB,
  due: null, atRisk: null, progress: null, mayPlan: true, products: [], mayTakeOff: true, waitsFor: [], waitsForPeople: null, ...over,
})
const read = (over: Partial<TaskSubtasks> = {}): TaskSubtasks => ({
  progress: { done: 1, total: 4, inProgress: 0, todo: 3, backlog: 0 }, unseen: 0, atRisk: null, milestone: null, operational: false, milestoneFrom: null, subtasks: [row()], ...over,
})
const change = vi.fn((_what: string, work: () => Promise<unknown>) => { void work() })
const task = { id: 't1', key: 'WEB-1', title: 'Open the shop', type: null, project: WEB }
const draw = (r: TaskSubtasks, mayAdd = false) => render(<MemoryRouter><Subtasks task={task} read={r} change={change} mayAdd={mayAdd} /></MemoryRouter>)

beforeEach(() => { h.takeOff.mockReset().mockResolvedValue({ taken: 1 }); h.added = undefined; h.error = null; change.mockClear() })
afterEach(cleanup)

describe('Progress @SC-2448', () => {
  it('says how much of everything beneath is done, and how much of it they can’t see', () => {
    draw(read({ unseen: 2 }))
    expect(screen.getByText('1 of 4 subtasks done')).toBeTruthy()
    expect(screen.getByRole('button', { name: "2 in projects you can't see" })).toBeTruthy()
  })

  it('is not there without subtasks', () => {
    draw(read({ progress: { done: 0, total: 0, inProgress: 0, todo: 0, backlog: 0 }, subtasks: [] }))
    expect(screen.queryByRole('region', { name: 'Progress' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Subtasks' })).toBeNull()
  })
})

describe('what a row waits for @SC-2468', () => {
  it('is the other row by its key, or how many here', () => {
    draw(read({ subtasks: [row({ waitsFor: ['APP-5'] }), row({ id: 's2', key: 'WEB-3', title: 'Test them', waitsFor: ['APP-5', 'WEB-2'] }), row({ id: 's3', key: 'WEB-4', title: 'Post them' })] }))
    const said = screen.getAllByRole('listitem').map(li => within(li).queryByText(/^Waits for/)?.textContent)
    expect(said).toEqual(['Waits for APP-5', 'Waits for 2 here', undefined])
    expect(screen.getByTitle('APP-5, WEB-2')).toBeTruthy()
  })
})

describe('what is out of sight @SC-2448', () => {
  const open = (mayRemove: boolean) => {
    h.added = { addedBy: [{ addedBy: 'u1', userId: 'u1', name: 'Mia', count: 5, removable: true }, { addedBy: 'u2', userId: 'u2', name: 'Sam', count: 1, removable: false }, { addedBy: 'agent', userId: null, name: 'An agent', count: 2, removable: true }], mayRemove }
    draw(read({ unseen: 6 }))
    fireEvent.click(screen.getByRole('button', { name: "6 in projects you can't see" }))
    return within(screen.getByRole('dialog', { name: "6 in projects you can't see" }))
  }

  it('opens who added how many; Remove asks first, and takes off what that person put right here', async () => {
    const dialog = open(true)
    expect(dialog.getAllByRole('listitem').map(li => li.textContent)).toEqual([expect.stringContaining('Mia added 5'), expect.stringContaining('Sam added 1'), expect.stringContaining('An agent added 2')])
    expect(dialog.queryByRole('button', { name: 'Remove what Sam added' })).toBeNull()
    fireEvent.click(dialog.getByRole('button', { name: 'Remove what Mia added' }))
    expect(h.takeOff).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove what Mia added?' })).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(h.takeOff).toHaveBeenCalledWith({ taskId: 't1', addedBy: 'u1' }))
  })

  it('takes off what agents added as one group', async () => {
    const dialog = open(true)
    expect(dialog.getByText('An agent added 2')).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Remove what An agent added' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove what An agent added?' })).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(h.takeOff).toHaveBeenCalledWith({ taskId: 't1', addedBy: 'agent' }))
  })

  it('offers no Remove to someone who doesn’t plan here', () => {
    expect(open(false).queryByRole('button', { name: /Remove/ })).toBeNull()
  })

  it('says why a Remove failed', async () => {
    h.takeOff.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 409, data: { message: 'It may have been taken off already.' } }))
    fireEvent.click(open(true).getByRole('button', { name: 'Remove what Mia added' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove what Mia added?' })).getByRole('button', { name: 'Remove' }))
    expect((await screen.findByRole('alert')).textContent).toContain('It may have been taken off already.')
  })
})

describe('the subtasks @SC-2448', () => {
  it('end with adding one for who plans here, though there are none yet', () => {
    draw(read({ subtasks: [] }), true)
    expect(within(screen.getByRole('region', { name: 'Subtasks' })).getByRole('button', { name: 'Add a subtask' })).toBeTruthy()
    cleanup()
    draw(read())
    expect(screen.queryByRole('button', { name: 'Add a subtask' })).toBeNull()
  })

  it('a row says its type, key, project, risk, its own status, its count and its due date, and opens its page', () => {
    draw(read({ subtasks: [row({ key: 'APP-4', title: 'Pay in the app', type: { name: 'Epic', kind: 'EPIC' }, status: 'With legal', project: APP, due: '2027-01-20', atRisk: 'Due 20 Jan 2027, after Launch', progress: { done: 2, total: 6 } })] }))
    const item = screen.getByRole('listitem')
    expect(within(item).getByRole('link', { name: 'Pay in the app' }).getAttribute('href')).toBe('/tasks/APP-4')
    for (const words of ['Epic', 'APP-4', '· Mobile app', 'At risk', 'With legal', '2 of 6', '20 Jan 2027']) expect(within(item).getByText(words)).toBeTruthy()
    expect(within(item).getByTitle('Due 20 Jan 2027, after Launch')).toBeTruthy()
  })

  it('takes one off through the change, which says why when it fails', () => {
    draw(read())
    fireEvent.click(screen.getByRole('button', { name: 'WEB-2: more' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from WEB-1' }))
    expect(h.takeOff).toHaveBeenCalledWith({ taskId: 't1', subtaskId: 's1' })
  })

  it('asks first where only someone else could put it back, and offers nothing where they plan neither side', () => {
    draw(read({ subtasks: [row({ key: 'APP-4', project: APP, mayPlan: false }), row({ id: 's2', key: 'APP-5', project: APP, mayPlan: false, mayTakeOff: false })] }))
    expect(screen.queryByRole('button', { name: 'APP-5: more' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'APP-4: more' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from WEB-1' }))
    expect(h.takeOff).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove APP-4 from WEB-1?' })).getByRole('button', { name: 'Remove' }))
    expect(h.takeOff).toHaveBeenCalled()
  })

  it('folds a long list, and shows all of it when asked', () => {
    draw(read({ subtasks: Array.from({ length: 400 }, (_, n) => row({ id: `s${n}`, key: `WEB-${n + 2}` })) }))
    expect(screen.getAllByRole('listitem')).toHaveLength(30)
    fireEvent.click(screen.getByRole('button', { name: 'Show all 400' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(400)
  })
})
