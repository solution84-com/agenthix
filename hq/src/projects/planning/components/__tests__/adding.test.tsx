// @vitest-environment jsdom
/** Adding a subtask by its name, with its details, or one that is there already (tasks.md T8 to T10). */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('../../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const type = (project: string, id: string, name: string, kind: string) => ({ id: `${project}-${id}`, projectId: project, name, kind, icon: 'task', archivedAt: null, columns: [] })
const h = vi.hoisted(() => ({ types: {} as Record<string, unknown[]>, found: [] as unknown[], read: vi.fn(), create: vi.fn(), add: vi.fn(), opened: null as unknown }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string, args: { projectId?: string }) => ({ data: op === (h.read as unknown) ? h.types[args.projectId!] : h.found, error: null, dataUpdatedAt: 0, refetch: vi.fn() }),
  useAction: (a: unknown) => a, getTaskTypes: h.read, findTasks: 'findTasks', createTask: h.create, addSubtasks: h.add,
}))
const WEB = { id: 'p1', key: 'WEB', name: 'Website' }, OPS = { id: 'p2', key: 'OPS', name: 'Operations' }
vi.mock('../../../pages/NewTaskInMenu', () => ({ useNewTaskPlaces: () => [OPS, WEB] }))
vi.mock('../../../newTask/NewTaskIn', () => ({
  NewTaskIn: (p: { onMade: (t: unknown) => void; onCreated: (t: unknown) => void; onState: (s: unknown) => void }) => {
    h.opened = p
    return <><button onClick={() => { p.onMade({ id: 'n1', key: 'WEB-9' }); p.onCreated({ id: 'n1', key: 'WEB-9' }) }}>make it</button><button onClick={() => p.onState({ busy: false, written: true })}>write</button></>
  },
}))

import { QuickAdd } from '../task/QuickAdd'

const parent = { id: 't1', key: 'WEB-1', title: 'Open the shop', type: { name: 'Initiative', kind: 'INITIATIVE' }, project: WEB }
const onMade = vi.fn()
const box = () => screen.getByRole('textbox', { name: 'Add a subtask' }) as HTMLInputElement
const draw = (over = {}) => render(<QuickAdd parent={{ ...parent, ...over }} onMade={onMade} />)
const write = (name: string) => { act(() => box().focus()); fireEvent.change(box(), { target: { value: name } }) }

beforeEach(() => {
  h.types = { p1: [type('p1', 'task', 'Task', 'TASK'), type('p1', 'epic', 'Epic', 'EPIC'), type('p1', 'bug', 'Bug', 'CUSTOM')], p2: [type('p2', 'task', 'Task', 'TASK'), type('p2', 'epic', 'Epic', 'EPIC')] }
  h.found = []; h.opened = null
  h.create.mockReset().mockResolvedValue({ id: 'n1', number: 9 }); h.add.mockReset().mockResolvedValue({ added: 1 }); onMade.mockReset()
})
afterEach(cleanup)

describe('quick add @SC-2446', () => {
  it('shows its type and project only in use, already filled in: an initiative’s is an Epic, any other’s a Task', () => {
    draw()
    expect(screen.queryByRole('button', { name: /^Type/ })).toBeNull()
    act(() => box().focus())
    expect(screen.getByRole('button', { name: 'Type: Epic' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Project: Website' })).toBeTruthy()
    cleanup()
    draw({ type: { name: 'Epic', kind: 'EPIC' } })
    act(() => box().focus())
    expect(screen.getByRole('button', { name: 'Type: Task' })).toBeTruthy()
  })

  it('adds with Enter, then is empty, focused, and keeps the type and project', async () => {
    draw()
    write('Choose a shelf ')
    fireEvent.click(screen.getByRole('button', { name: 'Project: Website' }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Operations/ }))
    fireEvent.submit(box().closest('form')!)
    await waitFor(() => expect(h.create).toHaveBeenCalledWith({ projectId: 'p2', title: 'Choose a shelf', parentId: 't1', typeId: 'p2-epic' }))
    await waitFor(() => expect(box().value).toBe(''))
    expect(onMade).toHaveBeenLastCalledWith('n1')
    expect(document.activeElement).toBe(box())
    expect(screen.getByRole('button', { name: 'Project: Operations' })).toBeTruthy()
  })

  it('is made as the type shown though the project’s types are still being read', async () => {
    h.read.mockResolvedValue(h.types.p1)
    h.types = {}
    draw()
    write('Choose a shelf')
    fireEvent.submit(box().closest('form')!)
    await waitFor(() => expect(h.create).toHaveBeenCalledWith(expect.objectContaining({ typeId: 'p1-epic' })))
  })

  it('is a Task in a project that has no type of the one chosen', () => {
    draw()
    act(() => box().focus())
    fireEvent.click(screen.getByRole('button', { name: 'Type: Epic' }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Bug' }))
    fireEvent.click(screen.getByRole('button', { name: 'Project: Website' }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Operations/ }))
    expect(screen.getByRole('button', { name: 'Type: Task' })).toBeTruthy()
  })

  it('keeps the name it could not add, with why by the box, until it is changed', async () => {
    h.create.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 403, data: { message: 'This project is closed.' } }))
    draw()
    write('Choose a shelf')
    fireEvent.submit(box().closest('form')!)
    expect(await screen.findByText(/It wasn’t added\. This project is closed\./)).toBeTruthy()
    expect(box().value).toBe('Choose a shelf')
    expect(box().getAttribute('aria-invalid')).toBe('true')
    expect(screen.queryByRole('dialog')).toBeNull()
    write('Choose a shelf or two')
    expect(screen.queryByText(/It wasn’t added/)).toBeNull()
  })

  it('adds nothing without a name', () => {
    draw()
    fireEvent.submit(box().closest('form')!)
    expect(h.create).not.toHaveBeenCalled()
  })
})

describe('More details @SC-2446', () => {
  it('opens the form with what was typed and chosen, and the name leaves the box only once it is made', () => {
    draw()
    write('Choose a shelf')
    fireEvent.click(screen.getByRole('button', { name: 'More details' }))
    expect(screen.getByRole('dialog', { name: 'Create a subtask of WEB-1' })).toBeTruthy()
    expect(h.opened).toMatchObject({ parentSettled: true, project: WEB, defaults: { title: 'Choose a shelf', type: { kind: 'EPIC' }, parent: { id: 't1' } } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(box().value).toBe('Choose a shelf')
    fireEvent.click(screen.getByRole('button', { name: 'More details' }))
    fireEvent.click(screen.getByText('make it'))
    expect(box().value).toBe('')
    expect(onMade).toHaveBeenLastCalledWith('n1')
  })

  it('asks before it is closed with something written in it', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'More details' }))
    fireEvent.click(screen.getByText('write'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Leave without creating it?' })).getByRole('button', { name: 'Leave' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('Add existing @SC-2446', () => {
  const found = (id: string, title: string, from: unknown = null) => ({ id, key: `WEB-${id}`, title, type: null, state: 'TODO', project: WEB, parent: from })

  it('takes several, says where each moves from, and puts them all under the task', async () => {
    h.found = [found('4', 'Paint the wall'), found('5', 'Order shelves', { key: 'WEB-3', name: 'Fit out', date: null }), found('6', 'Call the van', { name: 'Moving', date: null })]
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Add existing' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Add to WEB-1' }))
    expect(dialog.getByText('· moves here from WEB-3 · Website')).toBeTruthy()
    expect(dialog.getByText('· moves here from Moving · Website')).toBeTruthy()
    expect((dialog.getByRole('button', { name: 'Add' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(dialog.getByRole('checkbox', { name: /Paint the wall/ }))
    fireEvent.click(dialog.getByRole('checkbox', { name: /Order shelves/ }))
    fireEvent.click(dialog.getByRole('button', { name: 'Add 2' }))
    await waitFor(() => expect(h.add).toHaveBeenCalledWith({ taskId: 't1', subtaskIds: ['4', '5'] }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('keeps what was ticked when it is refused', async () => {
    h.add.mockRejectedValue(new Error('x'))
    h.found = [found('4', 'Paint the wall')]
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Add existing' }))
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Add 1' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect((screen.getByRole('checkbox', { hidden: true }) as HTMLInputElement).checked).toBe(true)
  })
})
