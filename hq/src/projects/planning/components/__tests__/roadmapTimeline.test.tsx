// @vitest-environment jsdom
/** The roadmap's third view (roadmap.md RD19 to RD19f): its rows, what is read when one is opened, adding in one, and whose dates may be dragged. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { answer, BAKERY, byDate, card, listed, section, unopened, VANS, without } from '../../__tests__/roadmapFixtures'

vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

type Asked = Record<string, unknown>
const ops = vi.hoisted(() => ({ data: {} as Record<string, unknown>, rows: (_: Record<string, unknown>): unknown => undefined, errors: {} as Record<string, unknown>, asked: [] as [string, Record<string, unknown>][], plan: vi.fn(), start: vi.fn(), refetch: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useAction: (a: unknown) => a,
  useQuery: (q: string, args: Asked = {}, opts?: { enabled?: boolean }) => {
    if (opts?.enabled === false) return { data: undefined, error: null, dataUpdatedAt: 0, refetch: ops.refetch }
    ops.asked.push([q, args])
    return { data: q === 'getTimelineRows' ? ops.rows(args) : ops.data[q], error: ops.errors[q] ?? null, dataUpdatedAt: Date.now(), refetch: ops.refetch }
  },
  getPins: 'getPins', getPanelList: 'getPanelList', getRoadmap: 'getRoadmap', getTimelineRows: 'getTimelineRows', getRoadmapWork: 'getRoadmapWork', getReleasedMilestones: 'getReleasedMilestones', getProjectSpaces: 'getProjectSpaces', getProjects: 'getProjects',
  getMilestoneOutOfSight: 'getMilestoneOutOfSight', getSubtasksOutOfSight: 'getSubtasksOutOfSight', getTaskTypes: 'getTaskTypes', getMilestoneChoices: 'getMilestoneChoices',
  updateTaskPlan: ops.plan, setTaskSchedule: ops.start, createMilestone: vi.fn(), createTask: vi.fn(), takeOffMilestone: vi.fn(), takeOffSubtask: vi.fn(), addTasksToSprint: vi.fn(), setTaskFieldValue: vi.fn(),
}))
vi.mock('../../../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: null, isConnected: false }) }))
vi.mock('../../../pages/useNow', () => { const now = new Date(2031, 3, 10, 12); return { useNow: () => now } })

import type { RoadmapGroup, RoadmapSection } from '../../roadmapTypes'
import type { TimelineRow, TimelineRows } from '../../timelineRows'
import type { AddTo } from '../task/addTo'
import { RoadmapView } from '../roadmap/RoadmapView'

vi.mock('../task/CreateSubtask', () => ({ CreateSubtask: () => null }))
vi.mock('../task/QuickAdd', () => ({
  QuickAdd: ({ to, onMade }: { to: AddTo; onMade: (id?: string) => void }) => <button onClick={() => onMade('t9')}>box: {to.kind} {to.kind === 'milestone' ? to.milestone.id : to.kind === 'parent' ? to.task.id : to.start?.id ?? '-'}</button>,
}))

function Where() { const { pathname, search } = useLocation(); return <output data-testid="where">{pathname + search}</output> }
const where = () => decodeURIComponent(screen.getByTestId('where').textContent!)
const show = (props: Partial<React.ComponentProps<typeof RoadmapView>> = {}, at = '/roadmap?view=timeline') => render(<MemoryRouter initialEntries={[at]}><RoadmapView projects={[listed()]} {...props} /><Where /></MemoryRouter>)
const roadmap = (sections: RoadmapSection[], none: RoadmapGroup['none'] = null, released = 0) => { ops.data.getRoadmap = answer(byDate(sections, none), { released, covers: { from: '2031-03-01', to: '2031-06-01' } }) }
const row = (n: number, over: Partial<TimelineRow> = {}): TimelineRow => ({ ...card(n, { type: { name: 'Task', kind: 'TASK' } }), dates: { start: null, beneath: null }, ...over })
const under = (rows: TimelineRow[], over: Partial<TimelineRows> = {}): TimelineRows => ({ rows, left: 0, unseen: 0, ...over })
const asked = (q: string) => ops.asked.filter(([name]) => name === q).map(([, args]) => args)
/** The rows as they stand: how deep, and what each says first. */
const drawn = () => screen.getAllByTestId(/^timeline-(milestone|task|ungrouped)$/).map(r => `${'  '.repeat(Number(r.dataset.depth))}${((r.dataset.testid === 'timeline-ungrouped' ? null : within(r).queryByRole('heading') ?? within(r).queryByRole('link')) ?? r).textContent!.replace(/[⚑▸▾]/g, '')}`)
const width = (px: number) => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ width: px, height: 0, top: 0, left: 0, right: px, bottom: 0, x: 0, y: 0, toJSON: () => ({}) }))
const dates = (start: string | null, beneath: { from: string; to: string } | null = null) => ({ dates: { start, beneath } })
const ungrouped = { done: 1, total: 3, atRisk: 0 }

beforeEach(() => {
  ops.data = { getRoadmapWork: { sprints: [], starts: [], startsCover: null, runs: { slices: [], unavailable: null } } }
  ops.rows = () => under([])
  ops.errors = {}
  ops.asked = []
  for (const f of [ops.plan, ops.start]) f.mockReset().mockResolvedValue({})
  width(1200)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('the rows @SC-2474', () => {
  it('are a milestone, open, then its cards, closed, then Ungrouped tasks; each with its dates', () => {
    roadmap([section(1, { cards: [card(4, { title: 'Shop', due: '2031-05-01', progress: { done: 0, total: 2 }, ...dates(null, { from: '2031-04-15', to: '2031-04-20' }) }), card(5, { title: 'Signs', ...dates(null) })], ungrouped, unseen: 2 })])
    show()
    expect(drawn()).toEqual(['Milestone 1', '  Shop', '  Signs', '  Ungrouped tasks3 tasks, 1 done'])
    const milestone = screen.getAllByTestId('timeline-milestone')[0]!
    expect(within(milestone).getByRole('img', { name: 'Milestone 1, Sun 4 May' })).toBeTruthy()
    expect(milestone.textContent).toMatch(/BAKE-101 · 4 May 2031 · Bakery · 1 of 3 done · 2 tasks you can't see/)
    expect(screen.getByRole('button', { name: 'Shop, due Thu 1 May, its subtasks, Tue 15 Apr to Sun 20 Apr, open' })).toBeTruthy()
    expect(screen.getByText('No date')).toBeTruthy()
    expect(asked('getRoadmap').at(-1)).toMatchObject({ dates: true, flow: false })
    // Nothing is read until it is opened.
    expect(asked('getTimelineRows')).toEqual([])
    expect(screen.queryByRole('button', { name: 'Subtasks of Signs' })).toBeNull()
  })

  it('open in their place, however deep, each read when it is opened, and say how many are out of sight', () => {
    roadmap([section(1, { cards: [card(4, { title: 'Shop', progress: { done: 0, total: 5 } }), card(5, { title: 'Signs' })] })])
    ops.rows = ({ taskId }) => (taskId === 't4' ? under([row(6, { title: 'Oven', progress: { done: 0, total: 1 } }), row(7, { title: 'Bread', project: VANS })], { unseen: 2 }) : under([row(8, { title: 'Gas' })]))
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Subtasks of Shop' }))
    expect(drawn()).toEqual(['Milestone 1', '  Shop', '    Oven', '    Bread', '  Signs'])
    expect(screen.getByText("2 tasks you can't see")).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Subtasks of Oven' }))
    expect(drawn()).toEqual(['Milestone 1', '  Shop', '    Oven', '      Gas', '    Bread', '  Signs'])
    expect(asked('getTimelineRows').map(a => a.taskId)).toEqual(expect.arrayContaining(['t4', 't6']))
    fireEvent.click(screen.getByRole('button', { name: 'What is in Milestone 1' }))
    expect(drawn()).toEqual(['Milestone 1'])
  })

  it('Ungrouped tasks asks for its milestone’s, by its address where that is out of sight, and under No milestone by whose they are', () => {
    roadmap([section(1, { ungrouped }), unopened(2, { ungrouped })], without([], { ungrouped }))
    show({}, '/roadmap?view=timeline&from=BAKE&from=space:shops')
    const openers = () => screen.getAllByRole('button', { name: 'Ungrouped tasks' })
    // Its name opens the list of them: on the milestone's page, or the one of those with none.
    expect(screen.getAllByRole('link', { name: 'Ungrouped tasks' }).map(l => l.getAttribute('href'))).toEqual(['/milestones/BAKE-101#ungrouped', `/milestones/${'a2'.padEnd(32, '0')}#ungrouped`, '/milestones/none?from=BAKE&from=space%3Ashops'])
    for (const at of [0, 1, 2]) fireEvent.click(openers()[at]!)
    const seen = asked('getTimelineRows').map(({ skip: _, ...a }) => JSON.stringify(a))
    expect([...new Set(seen)].map(s => JSON.parse(s))).toEqual([{ milestone: 'm1' }, { milestone: 'a2'.padEnd(32, '0') }, { none: true, from: ['BAKE', 'space:shops'] }])
  })

  it('are shown 200 at a time', () => {
    roadmap([section(1, { cards: [card(4, { title: 'Shop', progress: { done: 0, total: 201 } })] })])
    ops.rows = ({ skip }) => (skip ? under([row(300)]) : under([row(6)], { left: 1 }))
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Subtasks of Shop' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 more' }))
    expect(asked('getTimelineRows').at(-1)).toMatchObject({ taskId: 't4', skip: 200 })
    expect(screen.getByText('Task 300')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Show \d+ more/ })).toBeNull()
  })

  it('that could not be read say so in their place, and the rest stay', () => {
    roadmap([section(1, { cards: [card(4, { title: 'Shop', progress: { done: 0, total: 1 } })] })])
    ops.rows = () => undefined
    ops.errors.getTimelineRows = new Error('no')
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Subtasks of Shop' }))
    expect(screen.getByText(/What is under Shop could not be read/)).toBeTruthy()
    expect(drawn()).toEqual(['Milestone 1', '  Shop'])
  })

  it('come under the same groups, which fold, then the released ones, closed, read with their dates', () => {
    ops.data.getRoadmap = answer([{ kind: 'project', project: BAKERY, sections: [section(1)], none: without([card(5)], { hidden: 2 }) }, { kind: 'unseen', sections: [unopened(3)], none: null }], { released: 1, covers: null })
    ops.data.getReleasedMilestones = { sections: [section(2, { milestone: { released: true, releasedAt: new Date('2031-01-01') }, cards: [card(8)] })], more: false, covers: null }
    show()
    expect(screen.getAllByTestId('roadmap-group').map(g => g.getAttribute('aria-label'))).toEqual(['Bakery', "Projects you can't see"])
    expect(drawn()).toEqual(['  Milestone 1', '  No milestone', '    Task 5', '  Milestone 3', 'Milestone 2'])
    expect(screen.getByText('2 cards hidden by the filters')).toBeTruthy()
    expect(asked('getReleasedMilestones').at(-1)).toMatchObject({ dates: true })
    fireEvent.click(screen.getByRole('button', { name: 'Bakery' }))
    expect(drawn()).toEqual(['  Milestone 3', 'Milestone 2'])
  })
})

describe('what shows is in the address @SC-2474', () => {
  it('the view and the scale, and Cards leaves nothing of them behind', () => {
    roadmap([section(1)])
    show({}, '/roadmap')
    fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Week' }))
    expect(where()).toBe('/roadmap?view=timeline&scale=week')
    fireEvent.click(screen.getByRole('radio', { name: 'Month' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Cards' }))
    expect(where()).toBe('/roadmap')
  })

  it('keeps its dates’ own tools out of the filters’ row', () => {
    roadmap([section(1)])
    show()
    const tools = screen.getByRole('toolbar', { name: 'Dates in view' })
    for (const name of ['Back', 'Today', 'Forward']) expect(within(tools).getByRole('button', { name })).toBeTruthy()
    expect(within(tools).queryByRole('button', { name: /Filter/ })).toBeNull()
  })
})

describe('adding in a row @SC-2477', () => {
  it('is a + on a milestone, No milestone and a task, for who plans there; none on Ungrouped tasks, a released one, one out of sight, or another’s task', () => {
    roadmap([section(1, { cards: [card(4, { title: 'Shop' }), card(5, { title: 'Theirs', mayPlan: false })], ungrouped }), section(2, { milestone: { released: true } }), unopened(3)], without([]))
    show()
    expect(screen.getAllByRole('button', { name: /^Add (to|an epic)/ }).map(b => b.getAttribute('aria-label'))).toEqual(['Add to Milestone 1', 'Add to Shop', 'Add an epic with no milestone'])
  })

  it('opens the row for what is added: a task’s subtasks, and Ungrouped tasks for one that is no card', () => {
    roadmap([section(1, { cards: [card(4, { title: 'Shop' })], ungrouped })])
    ops.rows = ({ taskId }) => under([taskId ? row(9, { title: 'Made here' }) : row(10, { title: 'Loose' })])
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Add to Shop' }))
    fireEvent.click(screen.getByRole('button', { name: 'box: parent t4' }))
    expect(drawn()).toEqual(['Milestone 1', '  Shop', '    Made here', '  Ungrouped tasks3 tasks, 1 done'])
    expect(asked('getRoadmap').at(-1)).toMatchObject({ keep: ['t9'] })
    fireEvent.click(screen.getByRole('button', { name: 'Add to Milestone 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'box: milestone m1' }))
    expect(drawn().slice(-2)).toEqual(['  Ungrouped tasks3 tasks, 1 done', '    Loose'])
  })
})

describe('dates @SC-567 @SC-2476', () => {
  const pointer = (target: Element | Window, type: string, clientX: number) => act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, button: 0 })) })
  const drag = (el: Element, dx: number) => { pointer(el, 'pointerdown', 500); pointer(window, 'pointermove', 500 + dx); pointer(window, 'pointerup', 500 + dx) }
  const planned = { due: '2031-05-04', ...dates('2031-05-01') }

  it('are dragged by who plans the task, as its page changes them; refused, it says why', async () => {
    roadmap([section(1, { cards: [card(4, { title: 'Mine', ...planned }), card(5, { title: 'Theirs', mayPlan: false, ...planned })] })])
    ops.plan.mockRejectedValue(Object.assign(new Error('Closed'), { statusCode: 409 }))
    show()
    drag(screen.getByTestId('bar-t5'), 400)
    expect(ops.plan).not.toHaveBeenCalled()
    drag(screen.getByTestId('bar-t4'), 400)
    expect(ops.plan).toHaveBeenCalledWith({ taskId: 't4', planStart: expect.stringMatching(/^2031-/), planFinish: expect.stringMatching(/^2031-/) })
    await waitFor(() => expect(screen.getByText('The dates weren’t changed')).toBeTruthy())
  })

  const work = {
    sprints: [{ id: 's', label: 'Sprint 1', startDate: '2031-04-07', finishDate: '2031-04-20', finishedAt: null }], starts: [{ taskId: 't4', startAt: new Date('2031-04-11T09:00:00Z') }, { taskId: 't5', startAt: new Date('2031-04-11T09:00:00Z') }], startsCover: { from: '2031-04-11', to: '2031-04-11' },
    runs: { slices: [{ runId: 'r', taskId: 't4', status: 'COMPLETED', start: '2031-04-09T09:00:00Z', end: '2031-04-09T12:00:00Z' }], unavailable: null },
  }
  it('in one project’s roadmap have its sprints on top and, on its own rows, start times and work; every project’s asks for none', () => {
    ops.data.getRoadmapWork = work
    roadmap([section(1, { cards: [card(4, { title: 'Mine', ...planned }), card(5, { title: 'Elsewhere', project: VANS, ...planned })] })])
    show({ only: 'p1', projects: [listed({ myRole: 'MEMBER' })] })
    expect(screen.getByTitle(/^Sprint 1 · /)).toBeTruthy()
    expect([screen.getAllByTestId('slice').length, screen.getByTestId('play-t4').textContent, screen.queryByTestId('play-t5')]).toEqual([1, '▶', null])
    cleanup()
    ops.asked = []
    show()
    expect(asked('getRoadmapWork')).toEqual([])
    expect(screen.queryByTestId('slice')).toBeNull()
  })

  it('say that the site could not be asked, beside the rows', () => {
    ops.data.getRoadmapWork = { ...work, runs: { slices: [], unavailable: 'no answer' } }
    roadmap([section(1)])
    show({ only: 'p1' })
    expect(screen.getByText(/Runs could not be read from the site/)).toBeTruthy()
    expect(drawn()).toEqual(['Milestone 1'])
  })
})

describe('on a phone @SC-569', () => {
  it('has the same rows with their dates in words, and no chart', () => {
    width(390)
    roadmap([section(1, { cards: [card(4, { title: 'Shop', due: '2031-05-04', ...dates('2031-05-01') }), card(5, { title: 'Signs' })] })])
    show()
    expect(drawn()).toEqual(['Milestone 1', '  Shop', '  Signs'])
    expect(screen.getAllByTestId('timeline-task').map(r => r.lastElementChild!.textContent)).toEqual(['1 May – 4 May', 'No date'])
    expect([screen.queryByTestId('timeline-track'), screen.queryByRole('toolbar', { name: 'Dates in view' })]).toEqual([null, null])
  })
})
