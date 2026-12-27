import { describe, expect, it } from 'vitest'
import type { ViewCardData, ViewColumnData } from '@agenthix/ui/board'
import type { BoardChoices } from '../../boardChoices'
import {
  applyOverrides, boardWhat, BUILT_IN_SPECS, columnsAreTheStates, countsLine, filterWords, isChanged, overridesFor, withParentChoice, type ViewSpec,
} from '../boardViewModel'
import { cardMenu, ASSIGN_AN_AGENT_FIRST, THE_SYSTEM_MOVES_THESE, type CardMenuContext } from '../boardCardMenu'
import { columnsMenu, filterControls, type ParentPanel } from '../boardControls'
import { viewCard, finishingColumn, movedColumns, slotWords } from '../boardCards'
import { screenOf } from '../useBoardsToolUrl'

const col = (id: string, name: string, state: 'BACKLOG' | 'TODO' | 'IN_PROGRESS' | 'DONE', defaultForState = true) =>
  ({ id, typeId: 'x', name, colour: 'neutral' as const, order: 0, state, defaultForState })

const choices: BoardChoices = {
  types: [
    { id: 'task', projectId: 'p', name: 'Task', icon: 'task', kind: 'TASK', madeFromVersionId: null, archivedAt: null,
      columns: [col('t1', 'Backlog', 'BACKLOG'), col('t2', 'To do', 'TODO'), col('t3', 'In progress', 'IN_PROGRESS'), col('t4', 'Done', 'DONE')] },
    { id: 'feat', projectId: 'p', name: 'Feature request', icon: 'feature', kind: 'CUSTOM', madeFromVersionId: null, archivedAt: null,
      columns: [col('f1', 'Submitted', 'BACKLOG'), col('f2', 'Accepted', 'TODO'), col('f3', 'Building', 'IN_PROGRESS'), col('f4', 'Shipped', 'DONE')] },
  ],
  fields: [],
  parents: [{ id: 'e1', key: 'WEB-20', name: 'Launch pages' }],
  agents: [{ id: 'w', name: 'Writer' }],
  sprints: { current: { id: 's4', name: 'Sprint 4' }, upcoming: [{ id: 's5', name: 'Sprint 5' }], past: [] },
}

const bugs: ViewSpec = { kind: 'TYPE', typeId: 'feat', fieldId: null, filter: {} }

describe('a card', () => {
  it('says which connected agent has it', () => {
    const connectedAgent = { userId: 'u1', name: 'Priya', via: 'Codex' }
    expect(viewCard({ id: 't', key: 'WEB-1', title: 'x', agent: null, connectedAgent } as unknown as Parameters<typeof viewCard>[0])).toMatchObject({ agent: null, connectedAgent })
  })
})

describe('the view a board shows', () => {
  it('is what was saved, with what the address changes; a cleared part is "any"', () => {
    const saved: ViewSpec = { ...bugs, filter: { sprint: { current: true }, parentId: 'e1' } }
    const view = applyOverrides(saved, { parent: 'any', agent: 'w' })
    expect(view.filter).toEqual({ sprint: { current: true }, agentId: 'w' })
    expect(isChanged(saved, view)).toBe(true)
    expect(overridesFor(saved, view)).toEqual({ parent: 'any', agent: 'w' })
    expect(isChanged(saved, applyOverrides(saved, {}))).toBe(false)
  })

  it('changes its columns, and a type board drops a Type filter', () => {
    const view = applyOverrides({ ...BUILT_IN_SPECS.state, filter: { typeId: 'feat', sprint: { none: true } } }, { cols: 'type:feat' })
    expect(view).toEqual({ kind: 'TYPE', typeId: 'feat', fieldId: null, filter: { sprint: { none: true } } })
  })

  it('is said in words, with how many of its tasks are shown', () => {
    expect(filterWords({ sprint: { current: true }, parentId: 'e1' }, choices)).toEqual(['Sprint: current', 'Parent: Launch pages'])
    expect(countsLine(bugs, choices, { total: 16, shown: 16 }, true)).toBe("Feature request's columns · every sprint, parent and agent · 16 tasks")
    expect(countsLine({ ...bugs, filter: { sprint: { current: true } } }, choices, { total: 16, shown: 4 }, true))
      .toBe("Feature request's columns · Sprint: current · 4 of 16 tasks shown")
    expect(countsLine({ ...bugs, filter: { sprint: { current: true } } }, choices, { total: 0, shown: 0 }, false))
      .toBe("Not saved yet · Feature request's columns · Sprint: current")
  })

  it('lists a type in Columns only when its columns differ from the four states', () => {
    expect(columnsAreTheStates(choices.types[0]!)).toBe(true)
    expect(columnsAreTheStates(choices.types[1]!)).toBe(false)
  })
})

describe('the address of a board', () => {
  it('names the board, the view changed on it, and a task opened from it', () => {
    expect(screenOf(new URLSearchParams(''))).toEqual({ kind: 'list' })
    expect(screenOf(new URLSearchParams('board=state&bsprint=current'))).toEqual({ kind: 'board', board: 'state', overrides: { sprint: 'current' } })
    expect(screenOf(new URLSearchParams('board=b1&btask=WEB-14'))).toEqual({ kind: 'task', board: 'b1', overrides: {}, taskKey: 'WEB-14' })
  })
})

const card = (over: Partial<ViewCardData> = {}): ViewCardData => ({
  id: 'c1', key: 'WEB-105', title: 'Newsletter sign-up',
  type: { id: 'feat', name: 'Feature request', icon: 'feature', kind: 'CUSTOM' }, state: 'BACKLOG', executionState: 'NOT_STARTED',
  agent: { id: 'w', name: 'Writer' }, ...over,
})
const columns: ViewColumnData[] = [
  { key: 'BACKLOG', name: 'Backlog', state: 'BACKLOG', count: 1, cards: [card()] },
  { key: 'TODO', name: 'To do', state: 'TODO', count: 1, cards: [card({ id: 'c2', key: 'WEB-17', state: 'TODO' })] },
]

describe('a drop and its slot', () => {
  it('on the task state board says which of the type\'s columns a card lands in', () => {
    expect(slotWords(BUILT_IN_SPECS.state, choices, columns, card(), { column: 'TODO', index: 0 })).toBe("Lands in Accepted, Feature request's To do status")
    expect(slotWords(BUILT_IN_SPECS.state, choices, columns, card(), { column: 'BACKLOG', index: 0 })).toBe('Drops here · Backlog, 1st')
  })
  it('draws the moved card at once in its new place', () => {
    const moved = movedColumns(columns, 'c1', 'TODO', { afterTaskId: 'c2', beforeTaskId: null })
    expect(moved.map(c => c.cards.map(x => x.id))).toEqual([[], ['c2', 'c1']])
    expect(moved.map(c => c.count)).toEqual([0, 2])
  })
  it('folds the columns that finish the work', () => {
    expect(finishingColumn(BUILT_IN_SPECS.state, { key: 'DONE', name: 'Done', state: 'DONE', count: 0, cards: [] })).toBe(true)
    expect(finishingColumn(BUILT_IN_SPECS.execution, { key: 'FINISHED', name: 'Finished', state: null, count: 0, cards: [] })).toBe(true)
    expect(finishingColumn(BUILT_IN_SPECS.state, columns[0]!)).toBe(false)
  })
})

describe("a card's ⋯", () => {
  const ctx = (over: Partial<CardMenuContext> = {}): CardMenuContext => ({
    columns, readOnly: false, seesWork: true, choices, sprintOf: () => null, phone: false,
    on: { open: () => {}, run: () => {}, stop: () => {}, openInRuns: () => {}, moveTo: () => {}, setSprint: () => {} }, ...over,
  })
  const labels = (items: ReturnType<typeof cardMenu>) => items.map(i => i.label)

  it('runs a card not started, stops a running one, and runs a failed one again, an epic as any other', () => {
    expect(labels(cardMenu(card(), ctx()))).toEqual(['Open', 'Run', 'Move to', 'Sprint'])
    expect(labels(cardMenu(card({ executionState: 'RUNNING' }), ctx()))).toEqual(['Open', 'Stop', 'Open in Runs', 'Move to', 'Sprint'])
    expect(labels(cardMenu(card({ executionState: 'FAILED' }), ctx()))).toContain('Run again')
    expect(labels(cardMenu(card({ executionState: 'NEEDS_YOU' }), ctx()))).not.toContain('Run')
    expect(labels(cardMenu(card({ type: { id: 'e', name: 'Epic', icon: 'epic', kind: 'EPIC' } }), ctx()))).toEqual(['Open', 'Run', 'Move to', 'Sprint'])
  })

  it('greys Run with why on a card with no agent, and Move to on the execution board', () => {
    expect(cardMenu(card({ agent: null }), ctx()).find(i => i.label === 'Run')?.disabledReason).toBe(ASSIGN_AN_AGENT_FIRST)
    expect(cardMenu(card(), ctx({ readOnly: true })).find(i => i.label === 'Move to')?.disabledReason).toBe(THE_SYSTEM_MOVES_THESE)
  })

  it('offers a Planner no run, whatever its agent is doing, and every change of the plan', () => {
    const planner = cardMenu(card({ executionState: null }), ctx({ seesWork: false, whyNotWork: 'Members change it' }))
    expect(labels(planner)).toEqual(['Open', 'Move to', 'Sprint'])
    expect(planner.find(i => i.label === 'Move to')?.disabledReason).toBeUndefined()
  })

  it('offers a Viewer only Open: the page says why once @T5b @SC-2492', () => {
    const viewer = cardMenu(card({ executionState: null }), ctx({ seesWork: false, whyNotPlan: 'Planners and members change it' }))
    expect(labels(viewer)).toEqual(['Open'])
  })

  it('in a closed project offers a Member only Open, run and plan alike @T5b @SC-2492', () => {
    expect(labels(cardMenu(card(), ctx({ whyNotPlan: 'Closed', whyNotWork: 'Closed' })))).toEqual(['Open'])
  })

  it('on a phone, puts Run first and adds Move up and Move down', () => {
    expect(labels(cardMenu(card(), ctx({ phone: true })))).toEqual(['Run', 'Open', 'Move to', 'Move up', 'Move down', 'Sprint'])
  })
})

describe('the Columns menu and the Parent filter @SC-2460', () => {
  const none = () => {}
  it('offers the execution state only to who sees the work', () => {
    expect(columnsMenu(BUILT_IN_SPECS.state, choices, none, true).map(i => i.key)).toContain('execution')
    expect(columnsMenu(BUILT_IN_SPECS.state, choices, none, false).map(i => i.key)).not.toContain('execution')
  })

  it('searches for a parent, sets and clears it', () => {
    const chosen: unknown[] = []
    let set: Parameters<ParentPanel>[0]['set'] = none
    const parent = filterControls(BUILT_IN_SPECS.state, choices, v => chosen.push(v.filter), to => { set = to.set; return null }).find(f => f.id === 'parent')!
    expect(parent.value).toBeNull()
    parent.panel!(none)
    set({ id: 'far', name: 'Pay in three' })
    set(null)
    expect(chosen).toEqual([{ parentId: 'far' }, {}])
  })

  it('names a parent of another project where the reader can open it', () => {
    const spec = { ...BUILT_IN_SPECS.state, filter: { parentId: 'far' } }, far = { id: 'far', key: 'OPS-12', name: 'Pay in three' }
    const what = (c: BoardChoices | undefined) => boardWhat(spec, { typeName: null, fieldName: null }, c)
    expect(what(withParentChoice(choices, far))).toBe('every type, by task state · Parent: Pay in three')
    expect(what(withParentChoice(choices, null))).toBe('every type, by task state · Parent: A task you can’t open')
  })

  it('offers Current sprint while none is in progress, saying it shows none until one starts; with no sprints at all it is greyed', () => {
    const between = { ...choices, sprints: { current: null, upcoming: [{ id: 's5', name: 'Sprint 5' }], past: [{ id: 's4', name: 'Sprint 4' }] } }
    const current = (c: BoardChoices) => filterControls(BUILT_IN_SPECS.state, c, () => {}, () => null).find(f => f.id === 'sprint')!.choices!.find(c => c.key === 'current')!
    expect(current(between)).toMatchObject({ hint: 'No sprint is in progress: it shows none until one starts', disabledReason: undefined })
    const none = { ...choices, sprints: { current: null, upcoming: [], past: [] } }
    expect(current(none)).toMatchObject({ disabledReason: 'This project has no sprints yet: start them on Sprints' })
  })

  it('says a board of the current sprint shows none while no sprint is in progress', () => {
    const spec = { ...BUILT_IN_SPECS.state, filter: { sprint: { current: true as const } } }
    const between = { ...choices, sprints: { current: null, upcoming: [{ id: 's5', name: 'Sprint 5' }], past: [], noneInProgress: true } }
    expect(countsLine(spec, between, { total: 3, shown: 0 }, true)).toContain('Sprint: current, none in progress')
    expect(countsLine(spec, choices, { total: 3, shown: 2 }, true)).toContain('Sprint: current ·')
  })
})
