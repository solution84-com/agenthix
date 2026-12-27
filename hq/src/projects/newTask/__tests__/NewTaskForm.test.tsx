// @vitest-environment jsdom
/** New task (TK1, D11, D12, N2): pick a type, start in Backlog, the column it was added from or any other of the type's, a focused form. */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react'
import type { TaskState, TaskTypeView } from '@agenthix/core'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <div>{content}</div> }))

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown>, asked: undefined as unknown }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string, a: unknown, o?: { enabled?: boolean }) => ({ data: o?.enabled === false ? undefined : op === 'getMilestoneChoices' ? (h.asked = a, h.data[op]) : h.data[op], error: null, dataUpdatedAt: 0, refetch: vi.fn() }),
  findTasks: 'findTasks', getMilestoneChoices: 'getMilestoneChoices', getTask: 'getTask', getProjectProducts: 'getProjectProducts',
}))

import { NewTaskForm, type NewTaskFormProps } from '../NewTaskForm'

afterEach(() => { cleanup(); h.data = {} })

const STATES: TaskState[] = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE']
const type = (id: string, name: string, kind: TaskTypeView['kind'], names: string[]): TaskTypeView => ({
  id, projectId: 'p', name, icon: kind === 'EPIC' ? 'epic' : id === 'bug' ? 'bug' : 'task', kind, madeFromVersionId: null, archivedAt: null,
  columns: names.map((n, order) => ({ id: `${id}-${order}`, typeId: id, name: n, colour: 'neutral', order, state: STATES[order], defaultForState: true })),
})
const types = [
  type('task', 'Task', 'TASK', ['Backlog', 'To do', 'In progress', 'Done']),
  type('bug', 'Bug', 'CUSTOM', ['Reported', 'Triaged', 'Fixing', 'Verified']),
  type('epic', 'Epic', 'EPIC', ['Backlog', 'To do', 'In progress', 'Done']),
]

const WEB = { id: 'p', key: 'WEB', name: 'Website' }, OPS = { id: 'p2', key: 'OPS', name: 'Operations' }
const parent = { id: 'e1', key: 'WEB-3', title: 'Checkout', projectId: 'p' }
const field = (label: RegExp) => details().getByRole('button', { name: label })

function setup(over: Partial<NewTaskFormProps> = {}) {
  const props: NewTaskFormProps = {
    defaults: {}, types, agents: [{ id: 'a1', name: 'Dana' }], project: WEB, projects: [WEB, OPS], onProject: vi.fn(),
    sprints: [{ id: 's1', name: 'Sprint 1 (current)' }, { id: 's2', name: 'Sprint 2' }],
    fields: [{ id: 'f1', projectId: 'p', name: 'Severity', order: 0, archivedAt: null, options: [{ id: 'o1', fieldId: 'f1', name: 'Major', order: 0 }] }] as unknown as NewTaskFormProps['fields'],
    renderModel: () => <div>model picker</div>, renderWorkspace: () => <div>workspace field</div>, owners: [{ userId: 'sam', name: 'Sam' }, { userId: 'priya', name: 'Priya' }],
    onCreate: vi.fn().mockResolvedValue({ number: 9 }),
    onCreated: vi.fn(), onCancel: vi.fn(), ...over,
  }
  render(<NewTaskForm {...props} />)
  return props
}

const type_ = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const details = () => within(screen.getByRole('complementary', { name: 'Details' }))
const status = () => details().getByLabelText('Status') as HTMLSelectElement
const statusNow = () => status().selectedOptions[0].textContent

const pickAgent = () => {
  fireEvent.click(details().getByRole('button', { name: 'Agent: No agent' }))
  fireEvent.click(screen.getByRole('menuitemradio', { name: /Dana/ }))
}

describe('the new task page', () => {
  it('has Project, Type, Status, Sprint, Parent and Milestone (each None) under Plan, and a Fields group with the project’s fields, each —', () => {
    const props = setup()
    const plan = within(screen.getByRole('region', { name: 'Plan' }))
    expect((plan.getByLabelText('Sprint') as HTMLSelectElement).value).toBe('')
    expect([...(plan.getByLabelText('Sprint') as HTMLSelectElement).options].map(o => o.textContent)).toEqual(['None', 'Sprint 1 (current)', 'Sprint 2'])
    for (const name of [/^Parent: None/, /^Milestone: None/]) expect(plan.getByRole('button', { name })).toBeTruthy()
    const fields = within(screen.getByRole('region', { name: 'Fields' }))
    expect((fields.getByLabelText('Severity') as HTMLSelectElement).value).toBe('')
    expect(fields.getByRole('option', { name: '—' })).toBeTruthy()
    type_('Sprint', 's2')
    type_('Severity', 'o1')
    type_('Title', 'Fix the footer')
    fireEvent.submit(screen.getByRole('textbox', { name: 'Title' }).closest('form')!)
    expect(props.onCreate).toHaveBeenCalledWith(expect.objectContaining({ sprintId: 's2', fields: { f1: 'o1' } }))
  })

  it('picks Task first, and starts in its type’s Backlog column', () => {
    setup()
    const picker = details().getByLabelText('Type') as HTMLSelectElement
    expect([...picker.options].map(o => o.textContent)).toEqual(['Task', 'Bug', 'Epic'])
    expect(picker.value).toBe('task')
    expect(statusNow()).toBe('Backlog')
    type_('Type', 'bug')
    expect(statusNow()).toBe('Reported')
  })

  it('starts in any status of its type, and back in Backlog when the type changes', async () => {
    const p = setup()
    type_('Type', 'bug')
    expect([...status().options].map(o => o.textContent)).toEqual(['Reported', 'Triaged', 'Fixing', 'Verified'])
    type_('Status', 'bug-2')
    expect(statusNow()).toBe('Fixing')
    expect(screen.getByRole('button', { name: /^Details/ }).textContent).toContain('Bug · Fixing · Medium')
    type_('Title', 'Ship it')
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
    await waitFor(() => expect(p.onCreate).toHaveBeenCalledWith(expect.objectContaining({ typeId: 'bug', columnId: 'bug-2' })))
    type_('Type', 'task')
    expect(statusNow()).toBe('Backlog')
  })

  it('starts in the column it was added from (N2)', () => {
    setup({ defaults: { columnId: 'bug-2' } })
    expect((details().getByLabelText('Type') as HTMLSelectElement).value).toBe('bug')
    expect(statusNow()).toBe('Fixing')
  })

  it('says beside the owner that the others could not be read, and reads them again', () => {
    const onOwnersAgain = vi.fn()
    setup({ owners: [{ userId: 'u1', name: 'You' }], onOwnersAgain })
    expect(details().getByText('You')).toBeTruthy()
    expect(details().getByRole('status').textContent).toContain('Others not read')
    fireEvent.click(details().getByRole('button', { name: 'Try again' }))
    expect(onOwnersAgain).toHaveBeenCalledOnce()
  })

  it('offers an epic what it offers any task', () => {
    setup()
    pickAgent()
    type_('Type', 'epic')
    expect(screen.getByText('model picker')).toBeTruthy()
    for (const label of ['Sprint', 'Starts']) expect(details().getByLabelText(label)).toBeTruthy()
    expect(details().getByText('workspace field')).toBeTruthy()
  })

  it('fills the parent from the address, says which milestone it brings, and who it is for', () => {
    h.data.getTask = { milestone: { name: 'Launch' } }
    setup({ defaults: { parent } })
    expect(field(/^Parent: WEB-3 Checkout/)).toBeTruthy()
    expect(field(/^Milestone: Launch, from WEB-3/)).toBeTruthy()
    expect(details().getByRole('option', { name: 'Sam (you)' })).toBeTruthy()
  })

  it('takes a parent and a milestone from the search, and says who will see one of another project', async () => {
    h.data = {
      findTasks: [{ id: 'b', key: 'OPS-12', title: 'Pay later', type: null, state: 'TODO', project: OPS, parent: null }],
      getMilestoneChoices: [{ id: 'm1', key: 'WEB-9', name: 'Launch', date: null, project: WEB }],
    }
    const p = setup()
    fireEvent.click(field(/^Parent/))
    fireEvent.click(screen.getByRole('option', { name: /Pay later/ }))
    expect(details().getByText('People in Website will see its name and date.')).toBeTruthy()
    fireEvent.click(field(/^Milestone/))
    fireEvent.click(screen.getByRole('option', { name: /Launch/ }))
    type_('Title', 'Ship it')
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
    await waitFor(() => expect(p.onCreate).toHaveBeenCalledWith(expect.objectContaining({ parent: expect.objectContaining({ id: 'b' }), milestone: expect.objectContaining({ id: 'm1' }) })))
  })

  it('asks for neither where its parent is settled', () => {
    setup({ defaults: { parent }, settled: 'parent' })
    expect(details().queryByRole('button', { name: /^(Parent|Milestone)/ })).toBeNull()
  })

  it('offers their own space and what others read apart, once a milestone or a parent is chosen', () => {
    const SPACE = { id: 'own', key: 'ME', name: 'Your space', own: true }, shared = { id: 'm1', name: 'Launch', projectId: 'p' }
    const offered = () => within(details().getByLabelText('Project')).getAllByRole('option').map(o => o.textContent)
    const both = { projects: [WEB, OPS, SPACE], defaults: { milestone: shared } }
    setup(both)
    expect(offered()).toEqual(['Website', 'Operations'])
    cleanup()
    setup({ ...both, project: SPACE, defaults: { milestone: { ...shared, projectId: 'own' } } })
    expect(offered()).toEqual(['Your space'])
    cleanup()
    setup({ ...both, defaults: { parent } })
    expect(offered()).toEqual(['Website', 'Operations'])
    cleanup()
    setup({ ...both, defaults: {} })
    expect(offered()).toEqual(['Website', 'Operations', 'Your space'])
    cleanup()
    // hq answers what a task of the project chosen may be put on.
    setup({ projects: [WEB, OPS, SPACE], project: SPACE })
    fireEvent.click(field(/^Milestone/))
    expect(h.asked).toEqual({ projectId: 'own' })
  })

  it('offers someone who only plans its plan alone (T11)', () => {
    setup({ seesWork: false })
    expect(details().getAllByRole('heading').map(x => x.textContent)).toEqual(['Who', 'Plan', 'When', 'Fields', 'About'])
    expect(details().getByText('Sam (you)').tagName).not.toBe('OPTION')
    expect(details().queryByRole('button', { name: /^Agent/ })).toBeNull()
    expect(details().queryByLabelText('Starts')).toBeNull()
    expect(details().queryByText('workspace field')).toBeNull()
    expect(screen.queryByPlaceholderText(/paste or drop an image/)).toBeNull()
  })

  it('moves to another project with what was written', () => {
    const p = setup()
    type_('Title', 'Ship it')
    type_('Project', 'p2')
    expect(p.onProject).toHaveBeenCalledWith('p2')
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Ship it')
  })

  it('in a dialog has no header, and tells the dialog why it can’t be created and whether something would be lost', () => {
    const onState = vi.fn()
    setup({ onState, inDialog: true })
    expect(screen.queryByRole('banner')).toBeNull()
    expect(onState).toHaveBeenLastCalledWith({ busy: false, why: 'Give the task a title first', written: false })
    type_('Title', 'Ship it')
    expect(onState).toHaveBeenLastCalledWith({ busy: false, why: undefined, written: true })
  })

  it('makes the task of the type picked, and opens it when Create more is off', async () => {
    const p = setup()
    type_('Type', 'bug')
    type_('Title', 'Ship it')
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
    await waitFor(() => expect(p.onCreated).toHaveBeenCalledWith({ number: 9 }))
    expect(p.onCreate).toHaveBeenCalledWith(expect.objectContaining({ typeId: 'bug', columnId: '', title: 'Ship it' }))
  })

  it('stays, fresh, when Create more is on', async () => {
    const p = setup()
    fireEvent.click(screen.getByLabelText('Create more'))
    type_('Title', 'One')
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
    await waitFor(() => expect(p.onCreate).toHaveBeenCalledTimes(1))
    await waitFor(() => expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe(''))
    expect(p.onCreated).not.toHaveBeenCalled()
  })

  it('says why it failed in a centred dialog, keeps what was typed, and tries again', async () => {
    const onCreate = vi.fn().mockRejectedValueOnce(new Error('That model is not allowed here. Nothing was changed.')).mockResolvedValue({ number: 4 })
    const p = setup({ onCreate })
    type_('Title', 'Keep me')
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
    expect((await screen.findByRole('alert')).textContent).toContain('not allowed')
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Keep me')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(p.onCreated).toHaveBeenCalledWith({ number: 4 }))
    expect(onCreate).toHaveBeenCalledTimes(2)
  })

  it('has Cancel and its one filled button, Create task, in the header, and Details as a task has them', () => {
    setup()
    const header = within(screen.getByRole('banner', { name: 'New task' }))
    expect(header.getAllByRole('button').map(b => b.textContent)).toEqual(['Cancel', 'Create task'])
    expect(details().getAllByRole('heading').map(h => h.textContent)).toEqual(['Who', 'Plan', 'When', 'Fields', 'About'])
    expect(details().getByLabelText('Due')).toBeTruthy()
  })

  it('does not create without a title', () => {
    setup()
    expect((screen.getByRole('button', { name: 'Create task' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('a person who may no longer add a task here, with one half written', () => {
  const again = (over: Partial<NewTaskFormProps>) => {
    const props = { defaults: {}, types, agents: [{ id: 'a1', name: 'Dana' }], project: WEB, projects: [WEB, OPS], onProject: vi.fn(), sprints: [], fields: [], renderModel: () => null, renderWorkspace: () => null, owners: [{ userId: 'sam', name: 'Sam' }, { userId: 'priya', name: 'Priya' }], onCreate: vi.fn().mockResolvedValue({ number: 9 }), onCreated: vi.fn(), onCancel: vi.fn() }
    const view = render(<NewTaskForm {...props} />)
    type_('Title', 'Ship it')
    return { props, change: () => view.rerender(<NewTaskForm {...props} {...over} />) }
  }

  it('keeps the form open with its words, says so, and lets another project be chosen', () => {
    const f = again({ blockedReason: 'Planners and members change it' })
    f.change()
    const title = screen.getByLabelText('Title') as HTMLInputElement
    expect([title.value, title.matches(':disabled')]).toEqual(['Ship it', false])
    expect(screen.getByRole('status').textContent).toContain('You can’t add tasks to Website any more')
    type_('Project', 'p2')
    expect(f.props.onProject).toHaveBeenCalledWith('p2')
  })

  it('gets hq’s reason if they press Create, and the words stay', async () => {
    const onCreate = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { statusCode: 403, data: { message: 'It needs the Planner role.' } }))
    again({ blockedReason: 'Planners and members change it', onCreate }).change()
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
    expect((await screen.findByRole('alert')).textContent).toContain('It needs the Planner role.')
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Ship it')
  })

  it('is told what is left out when they only plan now', () => {
    const f = again({ seesWork: false })
    pickAgent()
    f.change()
    expect(screen.getByRole('status').textContent).toContain('Only members choose the owner, the agent')
  })
})
