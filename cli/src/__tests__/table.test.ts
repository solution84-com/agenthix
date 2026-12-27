import { describe, it, expect } from 'vitest'
import { UsageError } from '../commands.js'
import { columnsOf, fieldsOf, itemsOf, pickFields, table } from '../table.js'

const TASKS = [
  { taskId: 't1', key: 'SHOP-1', title: 'Pay', type: 'Story', column: 'Doing', columnId: 'c1', state: null, priority: 'HIGH', agent: { id: 'a1', name: 'Rowan' }, parent: null },
  { taskId: 't2', key: 'SHOP-2', title: 'Refund\nby card', type: null, column: 'Done', columnId: 'c2', state: 'DONE', priority: null, agent: null, parent: { key: 'SHOP-1', title: 'Pay' } },
]

describe('one task made or read @SC-2500', () => {
  it('takes the fields of the task hq made, and never those of the parent or the milestone beside a task', () => {
    expect(pickFields({ success: true, taskId: 't3', task: { taskId: 't3', key: 'SHOP-3', title: 'Child' } }, ['key', 'title'])).toEqual({ key: 'SHOP-3', title: 'Child' })
    const details = { taskId: 't3', taskKey: 'SHOP-3', title: 'Child', parent: { key: 'SHOP-1', title: 'Parent' }, milestone: null }
    expect(pickFields(details, ['taskKey', 'title'])).toEqual({ taskKey: 'SHOP-3', title: 'Child' })
    expect(() => pickFields(details, ['key'])).toThrow('No field key')
  })
})

describe('a list reads as a table @SC-2500', () => {
  it('finds the list an answer carries: the answer itself, or the one list its envelope wraps', () => {
    expect(itemsOf(TASKS)?.items).toHaveLength(2)
    expect(itemsOf({ tasks: TASKS, total: 2, note: null })).toMatchObject({ key: 'tasks', rest: { total: 2, note: null } })
    // Not a list: one record, a record holding records, an empty list, a list of plain values.
    expect(itemsOf({ key: 'SHOP-1', comments: [{ body: 'x' }], agent: { name: 'Rowan' } })).toBeNull()
    expect(itemsOf({ tasks: [], total: 0 })).toBeNull()
    expect(itemsOf(['a', 'b'])).toBeNull()
  })

  it('chooses columns people read, key and title first, ids left to --json', () => {
    expect(columnsOf(TASKS)).toEqual(['key', 'title', 'column', 'state', 'type', 'priority'])
    // With no key, the id is how a row is named.
    expect(columnsOf([{ id: 'm1', name: 'Launch', projectId: 'p1', released: false }])).toEqual(['id', 'name', 'released'])
  })

  it('prints a header and one line a row, a record by its name and a line break as a space', () => {
    const out = table(TASKS).split('\n')
    expect(out[0]).toMatch(/^KEY\s+TITLE\s+COLUMN\s+STATE\s+TYPE\s+PRIORITY$/)
    expect(out[1]).toMatch(/^SHOP-1\s+Pay\s+Doing\s+Story\s+HIGH$/)
    expect(out[2]).toMatch(/^SHOP-2\s+Refund by card\s+Done\s+DONE$/)
    expect(table([{ key: 'A', labels: ['gh:1', 'bug'], agent: { name: 'Rowan' } }])).toBe('KEY  LABELS     AGENT\nA    gh:1, bug  Rowan')
  })

  it('cuts a long cell short', () => {
    const [, row] = table([{ key: 'A', title: 'x'.repeat(200) }]).split('\n')
    expect(row!.length).toBeLessThan(80)
    expect(row).toMatch(/…$/)
  })
})

describe('--json with fields prints only those fields of each item @SC-2500', () => {
  it('reads a comma-separated list', () => {
    expect(fieldsOf('key,title, labels')).toEqual(['key', 'title', 'labels'])
    expect(() => fieldsOf('key,,title')).toThrow(UsageError)
  })

  it('picks the fields of each item of a list or an envelope, and of a single record', () => {
    expect(pickFields(TASKS, ['key', 'agent'])).toEqual([{ key: 'SHOP-1', agent: { id: 'a1', name: 'Rowan' } }, { key: 'SHOP-2', agent: null }])
    expect(pickFields({ tasks: TASKS, total: 2 }, ['key'])).toEqual([{ key: 'SHOP-1' }, { key: 'SHOP-2' }])
    expect(pickFields({ key: 'SHOP-1', title: 'Pay', comments: [{ body: 'x' }] }, ['title'])).toEqual({ title: 'Pay' })
    expect(pickFields({ tasks: [], total: 0 }, ['key'])).toEqual([])
  })

  it('refuses a field no item has, naming the fields there are', () => {
    expect(() => pickFields(TASKS, ['key', 'nope'])).toThrow(/No field nope.*key, title/)
  })
})
