import { describe, it, expect } from 'vitest'
import {
  dueGroupOf, dueText, filterChips, filterChoices, filterKindsOf, groupByDue, narrowedLine, scorecardsOf, todayText,
  withFilter, SORTS,
} from '../taskListWords'
import { DEFAULT_COLUMNS, columnsTemplate, columnsTemplates, orderedColumns, parseColumns, toggleColumn } from '../taskListColumns'
import type { TaskListCounts, TaskListPageData, TaskListRow } from '../taskListTypes'

const counts: TaskListCounts = { all: 33, backlog: 9, todo: 7, inProgress: 6, done: 11, late: 1, noAgent: 8 }

describe('the scorecards (T1) @SC-2459', () => {
  it('a project’s: All, the task states with Backlog first, then Late and No agent', () => {
    expect(scorecardsOf(counts, 'project').map(c => [c.label, c.count, c.detail])).toEqual([
      ['All', 33, 'in this project'],
      ['Backlog', 9, 'not committed yet'],
      ['To do', 7, null],
      ['In progress', 6, null],
      ['Done', 11, 'last 30 days'],
      ['Late', 1, 'past its due date'],
      ['No agent', 8, null],
    ])
  })

  it('Your tasks: the same cards for you, with no No agent and no run state', () => {
    const cards = scorecardsOf(counts, 'mine')
    expect(cards.map(c => c.label)).toEqual(['All', 'Backlog', 'To do', 'In progress', 'Done', 'Late'])
    expect(cards[0].detail).toBe('for you')
  })

  it('a narrowed list says what it shows against what it holds', () => {
    expect(narrowedLine({ shown: 4, total: 33 })).toBe('4 of 33 tasks')
    expect(narrowedLine(null)).toBeNull()
  })
})

describe('the orders (D14) @SC-2459', () => {
  it('a project sorts by Rank first; Your tasks by due date and offers no Rank', () => {
    expect(SORTS.project.map(s => s.label)).toEqual(['Rank', 'Priority', 'Due date', 'Recently updated', 'Newest'])
    expect(SORTS.mine.map(s => s.sort)).toEqual(['due', 'priority', 'updated', 'newest'])
  })
})

const options: TaskListPageData['options'] = {
  types: [{ id: 'Bug', name: 'Bug' }, { id: 'Task', name: 'Task' }], statuses: [
    { id: 'BACKLOG:Backlog', name: 'Backlog', state: 'BACKLOG' }, { id: 'BACKLOG:Reported', name: 'Reported', state: 'BACKLOG' }, { id: 'DONE:Done', name: 'Done', state: 'DONE' },
  ],
  parents: [{ id: 'e1', name: 'Launch pages' }], sprints: [{ id: 's4', name: 'Sprint 4' }], agents: [{ id: 'a1', name: 'Writer' }],
  owners: [{ id: 'u1', name: 'Avery Stone' }, { id: 'u2', name: 'Sam Okafor' }],
  projects: [{ id: 'p1', name: 'Website relaunch' }], fields: [{ id: 'f1', name: 'Launch stage', options: [{ id: 'o1', name: 'Copy' }] }],
}

describe('the filter chips (T3) @SC-2459', () => {
  it('names each filter in use with its value, and ✕ takes it away', () => {
    let f = withFilter({}, 'agent', 'a1')
    f = withFilter(f, 'type', 'Bug')
    f = withFilter(f, 'status', 'BACKLOG:Reported')
    f = withFilter(f, 'field:f1', 'o1')
    f = withFilter(f, 'archived', 'yes')
    expect(filterChips(f, 'project', options).map(c => c.label)).toEqual([
      'Type: Bug', 'Status: Backlog · Reported', 'Agent: Writer', 'Launch stage: Copy', 'Archived',
    ])
    f = withFilter(f, 'agent', null)
    f = withFilter(f, 'field:f1', null)
    f = withFilter(f, 'archived', null)
    expect(f).toEqual({ type: 'Bug', status: 'BACKLOG:Reported' })
  })

  it('names each type\'s statuses under the state they are in', () => {
    expect(filterChoices('status', options).map(c => [c.group, c.label])).toEqual([['Backlog', 'Backlog'], ['Backlog', 'Reported'], ['Done', 'Done']])
    expect(filterChips({ status: 'BACKLOG:Reported' }, 'project', options)[0].label).toBe('Status: Backlog · Reported')
    expect(filterChips({ status: 'DONE:Done' }, 'project', options)[0].label).toBe('Status: Done')
  })

  it('offers a project’s owners, and none on Your tasks, which are all one person’s', () => {
    expect(filterKindsOf('project', options)).toContain('owner')
    expect(filterChoices('owner', options).map(c => c.label)).toEqual(['Avery Stone', 'Sam Okafor'])
    expect(withFilter({}, 'owner', 'u2')).toEqual({ ownerUserId: 'u2' })
    expect(filterChips({ ownerUserId: 'u2' }, 'project', options).map(c => c.label)).toEqual(['Owner: Sam Okafor'])
    // Once their last task is somebody else's, the chip still says whose it was.
    const kept = { ownerUserId: 'u2', ownerName: 'Sam Okafor' }
    expect(filterChips(kept, 'project', { ...options, owners: [] }).map(c => c.label)).toEqual(['Owner: Sam Okafor'])
    expect(withFilter(kept, 'owner', null)).toEqual({})
    expect(filterKindsOf('mine', options)).not.toContain('owner')
  })

  it('Your tasks offers Project first, and no custom field', () => {
    expect(filterKindsOf('mine', options)).toEqual(['project', 'type', 'status', 'parent', 'sprint', 'agent', 'priority', 'operational'])
    expect(filterKindsOf('project', options)).toContain('field:f1')
  })

  it('still names a value the list no longer holds, and an option whose field is gone', () => {
    expect(filterChips({ parentId: 'gone' }, 'project', options)[0].label).toBe('Parent: one no longer listed')
    // Any task may be searched for, so the one chosen is named by itself.
    expect(filterChips({ parentId: 'far', parentName: 'Pay in three' }, 'project', options)[0].label).toBe('Parent: Pay in three')
    expect(withFilter({ parentId: 'far', parentName: 'Pay in three' }, 'parent', null)).toEqual({})
    const orphan = filterChips({ optionId: 'gone' }, 'project', options)
    expect(orphan.map(c => c.label)).toEqual(['Field: one no longer listed'])
    expect(withFilter({ optionId: 'gone' }, orphan[0].kind, null)).toEqual({})
  })
})

const now = new Date('2026-11-06T12:00:00') // a Friday
const row = (patch: Partial<TaskListRow>): TaskListRow => ({
  id: 't', key: 'WEB-2', number: 2, title: 'Write the home page copy', priority: 'HIGH', state: 'IN_PROGRESS', executionState: null,
  type: { name: 'Task', icon: 'task', kind: 'TASK' }, column: { id: 'c1', name: 'In progress' },
  project: { id: 'p1', key: 'WEB', name: 'Website relaunch' }, agent: null, runDetail: null, parent: { id: 'e1', key: 'WEB-20', name: 'Launch pages' },
  sprint: null, due: null, late: false, fields: {}, updatedAt: '2026-11-06T11:48:00', createdAt: '2026-11-01T10:00:00', progress: null,
  ...patch,
})

describe('a line (T2) @SC-2459', () => {
  it('writes when it is due, a late one with Late', () => {
    expect(dueText(row({ due: '2026-11-12' }), now)).toBe('12 Nov')
    expect(dueText(row({ due: '2026-11-04', late: true }), now)).toBe('Late · 4 Nov')
    expect(dueText(row({}), now)).toBeNull()
  })
})

describe('Your tasks by when (Y1) @SC-2459', () => {
  it('breaks by Late, This week, Next week, Later and No date, each only when it holds a line', () => {
    expect(dueGroupOf(row({ due: '2026-11-04', late: true }), now)).toBe('Late')
    expect(dueGroupOf(row({ due: '2026-11-08' }), now)).toBe('This week')
    expect(dueGroupOf(row({ due: '2026-11-03' }), now)).toBe('This week')
    expect(dueGroupOf(row({ due: '2026-11-09' }), now)).toBe('Next week')
    expect(dueGroupOf(row({ due: '2026-11-16' }), now)).toBe('Later')
    expect(dueGroupOf(row({}), now)).toBe('No date')
    expect(groupByDue([row({ due: '2026-11-20' }), row({})], now).map(g => g.group)).toEqual(['Later', 'No date'])
  })

  it('names the reader’s day as hq measures Late against it', () => {
    expect(todayText(new Date(2026, 10, 7, 23, 30))).toBe('2026-11-07')
  })
})

describe('the columns (Fields ▾) @SC-2459', () => {
  const fields = [{ id: 'f2', name: 'Audience', options: [] }, { id: 'f1', name: 'Launch stage', options: [] }]
  it('stand Status first, then the custom fields in the project’s order, then Parent, Sprint, Priority, Owner, Agent and Due', () => {
    expect(orderedColumns(['due', 'agent', 'owner', 'field:f1', 'priority', 'parent', 'column', 'field:f2'], fields)).toEqual(['column', 'field:f2', 'field:f1', 'parent', 'priority', 'owner', 'agent', 'due'])
    expect(orderedColumns(['column', 'agent', 'due', 'owner'], fields)).toEqual(['column', 'owner', 'agent', 'due'])
    expect(orderedColumns(['column', 'field:gone'], fields)).toEqual(['column'])
  })

  it('make the wide line’s grid, with the tick first when lines can be ticked', () => {
    expect(columnsTemplate(['column', 'agent', 'due'], false)).toBe('minmax(0,1fr) 8.5rem 9.5rem 6.5rem')
    expect(columnsTemplate(['column'], true)).toBe('24px minmax(0,1fr) 8.5rem')
    // With Parent added, the columns stand closer beside the docked chat, so a title keeps its room.
    expect(columnsTemplates(['column', 'parent', 'agent', 'due'], false)).toEqual({ wide: 'minmax(0,1fr) 6.5rem 7.5rem 7rem 6.25rem', widest: 'minmax(0,1fr) 8.5rem 11rem 9.5rem 6.5rem' })
    expect(columnsTemplates(['column', 'owner', 'agent', 'due'], false).wide).toBe('minmax(0,1fr) 6.5rem 7rem 7rem 6.25rem')
    // More than four give way to the title.
    expect(columnsTemplate(['column', 'parent', 'owner', 'agent', 'due'], false)).toBe('minmax(10rem,1fr) minmax(0,8.5rem) minmax(0,11rem) minmax(0,9.5rem) minmax(0,9.5rem) 6.5rem')
    const asItStarts = 'minmax(0,1fr) 8.5rem 9.5rem 6.5rem'
    expect(columnsTemplates(DEFAULT_COLUMNS, false)).toEqual({ wide: asItStarts, widest: asItStarts })
  })

  it('are Status, Agent and Due to start with; a choice someone stored keeps its Parent', () => {
    expect(DEFAULT_COLUMNS).toEqual(['column', 'agent', 'due'])
    expect(parseColumns(['column', 'parent', 'agent', 'due'])).toEqual(['column', 'parent', 'agent', 'due'])
  })

  it('toggle, and read back only what they know', () => {
    expect(toggleColumn(['column', 'agent'], 'agent')).toEqual(['column'])
    expect(toggleColumn(['column'], 'sprint')).toEqual(['column', 'sprint'])
    expect(parseColumns(['column', 'nonsense', 'field:f1', 3])).toEqual(['column', 'field:f1'])
    expect(parseColumns('column')).toBeNull()
  })
})
