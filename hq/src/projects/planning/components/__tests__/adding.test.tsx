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
const h = vi.hoisted(() => ({ types: {} as Record<string, unknown[]>, found: [] as unknown[], read: vi.fn(), create: vi.fn(), add: vi.fn(), put: vi.fn(), opened: null as unknown }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string, args: { projectId?: string }) => ({ data: op === (h.read as unknown) ? h.types[args.projectId!] : h.found, error: null, dataUpdatedAt: 0, refetch: vi.fn() }),
  useAction: (a: unknown) => a, getTaskTypes: h.read, findTasks: 'findTasks', createTask: h.create, addSubtasks: h.add, addToMilestone: h.put, takeOffSubtask: vi.fn(),
}))
const WEB = { id: 'p1', key: 'WEB', name: 'Website' }, OPS = { id: 'p2', key: 'OPS', name: 'Operations' }
vi.mock('../../../pages/NewTaskInMenu', () => ({ useNewTaskPlaces: () => [OPS, WEB], usePlacesFor: () => [OPS, WEB] }))
vi.mock('../../../newTask/NewTaskIn', () => ({
  NewTaskIn: (p: { onMade: (t: unknown) => void; onCreated: (t: unknown) => void; onState: (s: unknown) => void }) => {
    h.opened = p
    return <><button onClick={() => { p.onMade({ id: 'n1', key: 'WEB-9' }); p.onCreated({ id: 'n1', key: 'WEB-9' }) }}>make it</button><button onClick={() => p.onState({ busy: false, written: true })}>write</button></>
  },
}))

import { QuickAdd } from '../task/QuickAdd'
import { Subtasks } from '../task/Subtasks'

const parent = { id: 't1', key: 'WEB-1', title: 'Open the shop', type: { name: 'Initiative', kind: 'INITIATIVE' }, project: WEB }
const onMade = vi.fn()
const box = () => screen.getByRole('textbox', { name: 'Add a subtask' }) as HTMLInputElement
const draw = (over = {}) => render(<QuickAdd to={{ kind: 'parent', task: { ...parent, ...over } }} onMade={onMade} />)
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
    expect(h.opened).toMatchObject({ settled: 'parent', project: WEB, defaults: { title: 'Choose a shelf', type: { kind: 'EPIC' }, parent: { id: 't1' } } })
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

describe('when the person may no longer add one here', () => {
  const task = { ...parent }
  const read = { progress: { done: 0, total: 0, inProgress: 0, todo: 0, backlog: 0 }, unseen: 0, atRisk: null, milestone: null, milestoneFrom: null, operational: false, subtasks: [] }
  const card = (mayAdd: boolean) => <Subtasks task={task} read={read} change={vi.fn()} mayAdd={mayAdd} />

  it('the box stays with the name in it, and with why it was refused, until it is cleared', async () => {
    h.create.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 403, data: { message: 'A Viewer sees its tasks.' } }))
    const view = render(card(true))
    write('Choose a shelf')
    fireEvent.submit(box().closest('form')!)
    await screen.findByText(/A Viewer sees its tasks/)
    view.rerender(card(false))
    expect(box().value).toBe('Choose a shelf')
    expect(screen.getByText(/A Viewer sees its tasks/)).toBeTruthy()
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('the box goes at once where nothing is in it', () => {
    const view = render(card(true))
    act(() => box().focus())
    view.rerender(card(false))
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('More details stays open, whatever is in it', () => {
    const view = render(card(true))
    fireEvent.click(screen.getByRole('button', { name: 'More details' }))
    view.rerender(card(false))
    expect(screen.getByRole('dialog', { name: 'Create a subtask of WEB-1' })).toBeTruthy()
  })
})

describe('adding to a milestone @SC-2469', () => {
  const milestone = { id: 'm1', key: 'WEB-7', name: 'Opening day', date: null, project: WEB }
  const put = () => screen.getByRole('textbox', { name: 'Add a task' }) as HTMLInputElement
  const onto = (over = {}) => { render(<QuickAdd to={{ kind: 'milestone', milestone: { ...milestone, ...over } }} onMade={onMade} />); act(() => put().focus()) }

  it('makes an Epic in its project, due for it, and keeps the type and project chosen for the next', async () => {
    onto()
    expect(screen.getByRole('button', { name: 'Type: Epic' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Project: Website' })).toBeTruthy()
    fireEvent.change(put(), { target: { value: 'Fit the shelves' } })
    fireEvent.submit(put().closest('form')!)
    await waitFor(() => expect(h.create).toHaveBeenCalledWith({ projectId: 'p1', title: 'Fit the shelves', milestoneId: 'm1', typeId: 'p1-epic' }))
    await waitFor(() => expect(put().value).toBe(''))
    expect(screen.getByRole('button', { name: 'Type: Epic' })).toBeTruthy()
  })
  it('starts in the first project they plan in where they only see the milestone’s', () => {
    onto({ project: { id: 'p9', key: 'OTHER', name: 'Other' } })
    expect(screen.getByRole('button', { name: 'Project: Operations' })).toBeTruthy()
  })
  it('puts several that are there already on it, each saying the milestone it moves from', async () => {
    const found = (id: string, over = {}) => ({ id, key: `OPS-${id}`, title: `Task ${id}`, type: null, state: 'TODO', project: OPS, parent: { name: 'Under', key: 'OPS-99', date: null }, milestone: null, ...over })
    h.found = [found('1'), found('2', { milestone: { name: 'First round' } })]
    onto()
    fireEvent.click(screen.getByRole('button', { name: 'Add existing' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Add to Opening day' }))
    expect(dialog.getByText(/moves here from First round/)).toBeTruthy()
    expect(dialog.queryByText(/OPS-99/)).toBeNull()
    for (const box of dialog.getAllByRole('checkbox')) fireEvent.click(box)
    fireEvent.click(dialog.getByRole('button', { name: 'Add 2' }))
    await waitFor(() => expect(h.put).toHaveBeenCalledWith({ milestoneId: 'm1', taskIds: ['1', '2'] }))
    expect(h.add).not.toHaveBeenCalled()
  })
  it('opens the whole form with the milestone settled', () => {
    onto()
    fireEvent.change(put(), { target: { value: 'Fit the shelves' } })
    fireEvent.click(screen.getByRole('button', { name: 'More details' }))
    expect(screen.getByRole('dialog', { name: 'Create a task for Opening day' })).toBeTruthy()
    expect(h.opened).toMatchObject({ settled: 'milestone', project: WEB, defaults: { title: 'Fit the shelves', type: { kind: 'EPIC' }, milestone: { id: 'm1', name: 'Opening day', projectId: 'p1' } } })
  })
})

describe('adding with no milestone @SC-2470', () => {
  const name = () => screen.getByRole('textbox', { name: 'Add an epic' }) as HTMLInputElement
  it('asks for the project where the section has none, and offers only what has a card there', async () => {
    const left = vi.fn()
    render(<QuickAdd to={{ kind: 'none' }} inUseAtFirst onLeave={left} onMade={onMade} />)
    expect(document.activeElement).toBe(name())
    expect(screen.queryByRole('button', { name: 'Add existing' })).toBeNull()
    fireEvent.change(name(), { target: { value: 'Second shop' } })
    fireEvent.submit(name().closest('form')!)
    expect(screen.getByText(/Choose its project first/)).toBeTruthy()
    expect(h.create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Choose its project' }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Website/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Type: Epic' }))
    expect(screen.getAllByRole('menuitemradio').map(o => o.textContent)).toEqual(['Epic'])
    fireEvent.submit(name().closest('form')!)
    await waitFor(() => expect(h.create).toHaveBeenCalledWith({ projectId: 'p1', title: 'Second shop', typeId: 'p1-epic' }))
    await waitFor(() => expect(name().value).toBe(''))
    fireEvent.keyDown(name(), { key: 'Escape' })
    expect(left).toHaveBeenCalled()
  })
  it('starts in the section’s own project', () => {
    render(<QuickAdd to={{ kind: 'none', start: WEB }} inUseAtFirst onMade={onMade} />)
    expect(screen.getByRole('button', { name: 'Project: Website' })).toBeTruthy()
  })
})
