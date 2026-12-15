import { describe, it, expect } from 'vitest'
import type { TaskState, TaskTypeView } from '@agenthix/core'
import { canCreate, emptyNewTask, forAnotherProject, freshAfterCreate, onceTypesAreRead, showsModel, subtaskType, withChange } from '../newTaskState'

const type = (id: string, kind: TaskTypeView['kind'], names: string[], archivedAt: Date | null = null): TaskTypeView => ({
  id, projectId: 'p', name: id, icon: 'task', kind, madeFromVersionId: null, archivedAt,
  columns: names.map((name, order) => ({
    id: `${id}-${order}`, typeId: id, name, colour: 'neutral', order, defaultForState: true,
    state: (['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE'] as TaskState[])[order],
  })),
})
const parent = { id: 'e1', key: 'WEB-3', title: 'Checkout', projectId: 'p' }
const types = [
  type('old', 'CUSTOM', ['B', 'T', 'I', 'D'], new Date()),
  type('task', 'TASK', ['Backlog', 'To do', 'In progress', 'Done']),
  type('bug', 'CUSTOM', ['Reported', 'Triaged', 'Fixing', 'Verified']),
  type('epic', 'EPIC', ['Backlog', 'To do', 'In progress', 'Done']),
]

describe('a new task', () => {
  it('is a Task in its type’s Backlog until another type or column is asked for (D11, N2)', () => {
    expect(emptyNewTask({}, types)).toMatchObject({ typeId: 'task', columnId: '' })
    expect(emptyNewTask({ typeId: 'bug' }, types)).toMatchObject({ typeId: 'bug', columnId: '' })
    // A board's column names its type.
    expect(emptyNewTask({ columnId: 'bug-2' }, types)).toMatchObject({ typeId: 'bug', columnId: 'bug-2' })
    expect(emptyNewTask({ typeId: 'task', columnId: 'bug-2' }, types).columnId).toBe('')
    expect(emptyNewTask({ typeId: 'old' }, types).typeId).toBe('task')
    expect(emptyNewTask({}, []).typeId).toBe('')
  })

  it('shows the model only once an agent is chosen, and drops it with the agent', () => {
    let v = emptyNewTask({}, types)
    expect(showsModel(v)).toBe(false)
    v = withChange(v, { agentId: 'a1' }, types)
    expect(showsModel(v)).toBe(true)
    v = withChange(v, { modelChoice: 'p/opus' }, types)
    v = withChange(v, { agentId: 'a2' }, types)
    expect(v.modelChoice).toBe('')
  })

  it('keeps everything chosen when the type becomes Epic: a type decides only the columns', () => {
    const v = { ...emptyNewTask({ parent }, types), agentId: 'a1', modelChoice: 'p/opus', startsAt: '2030-01-02T09:00' }
    expect(withChange(v, { typeId: 'epic' }, types)).toMatchObject({ agentId: 'a1', modelChoice: 'p/opus', startsAt: '2030-01-02T09:00', parent })
    expect(showsModel(v)).toBe(true)
  })

  it('drops a column that is not one of the new type’s own', () => {
    const v = withChange(emptyNewTask({ columnId: 'bug-2' }, types), { typeId: 'task' }, types)
    expect(v.columnId).toBe('')
  })

  it('needs a title and a type', () => {
    expect(canCreate(emptyNewTask({}, types))).toBe(false)
    expect(canCreate({ ...emptyNewTask({}, types), title: '  ' })).toBe(false)
    expect(canCreate({ ...emptyNewTask({}, types), title: 'Ship' })).toBe(true)
    expect(canCreate({ ...emptyNewTask({}, []), title: 'Ship' })).toBe(false)
  })

  it('starts the next one fresh, of the same type, in the same column, under the same parent and for the same milestone', () => {
    const given = { title: 'Tell support', description: 'Before the launch.', parent }
    const v = { ...emptyNewTask({ ...given, columnId: 'bug-2' }, types), agentId: 'a1', milestone: { id: 'm1', name: 'Launch', projectId: 'p' } }
    expect(v).toMatchObject(given)
    expect(freshAfterCreate(v, given, types)).toMatchObject({ title: '', description: '', agentId: '', parent, milestone: { id: 'm1' }, typeId: 'bug', columnId: 'bug-2' })
  })

  it('starts of a type by what it is, since each project has its own: an initiative’s subtask is an Epic, any other’s a Task (D10)', () => {
    expect(emptyNewTask({ type: subtaskType({ kind: 'INITIATIVE' }) }, types).typeId).toBe('epic')
    expect(emptyNewTask({ type: subtaskType({ kind: 'EPIC' }) }, types).typeId).toBe('task')
    expect(emptyNewTask({ type: { kind: 'CUSTOM', name: 'Bug' } }, types).typeId).toBe('bug')
    expect(emptyNewTask({ type: { kind: 'CUSTOM', name: 'Old' } }, types).typeId).toBe('task')
  })
})

describe('the same task for another project', () => {
  const elsewhere = [type('task2', 'TASK', ['Backlog', 'To do', 'In progress', 'Done']), { ...type('bug2', 'CUSTOM', ['New', 'Looked at', 'Fixing', 'Closed']), name: 'Bug' }]
  const v = { ...emptyNewTask({ parent, columnId: 'bug-2' }, types), title: 'Ship', description: 'text', due: '2030-01-05', agentId: 'a1', modelChoice: 'p/opus', workspaceId: 'w1', startsAt: '2030-01-02T09:00', sprintId: 's1', fields: { f1: 'o1' }, priority: 'HIGH' }

  it('keeps what is written and planned, and drops what is the first project’s own', () => {
    expect(forAnotherProject(v, types)).toMatchObject({ title: 'Ship', description: 'text', due: '2030-01-05', priority: 'HIGH', parent, agentId: '', modelChoice: '', workspaceId: undefined, startsAt: '', sprintId: '', fields: {}, typeId: '' })
  })

  it('takes the type of the same name and its status there, else a Task where its state starts', () => {
    expect(onceTypesAreRead(forAnotherProject(v, types), {}, elsewhere)).toMatchObject({ typeId: 'bug2', columnId: 'bug2-2' })
    expect(onceTypesAreRead(forAnotherProject({ ...v, columnId: 'bug-1' }, types), {}, elsewhere)).toMatchObject({ typeId: 'bug2', columnId: 'bug2-1' })
    expect(onceTypesAreRead(forAnotherProject(v, types), {}, [elsewhere[0]])).toMatchObject({ typeId: 'task2', columnId: 'task2-2' })
  })

  it('changes nothing while the types are read, or once they are', () => {
    const moved = forAnotherProject(v, types)
    expect(onceTypesAreRead(moved, {}, [])).toBe(moved)
    expect(onceTypesAreRead(v, {}, types)).toBe(v)
  })
})
