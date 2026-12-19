// @vitest-environment jsdom
/** Operational work on the roadmap, in each view, and the page of all of it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { answer, away, BAKERY, card, lane, listed, operationalTask, section, without } from '../../__tests__/roadmapFixtures'

vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
const ops = vi.hoisted(() => ({ data: {} as Record<string, unknown>, plan: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useAction: (a: unknown) => a, useQuery: (q: string) => ({ data: ops.data[q], error: null, dataUpdatedAt: Date.now(), refetch: vi.fn() }),
  getPins: 'getPins', getPanelList: 'getPanelList', getRoadmap: 'getRoadmap', getRoadmapWork: 'getRoadmapWork', getTimelineRows: 'getTimelineRows', getProjectSpaces: 'getProjectSpaces', getProjects: 'getProjects', getReleasedMilestones: 'getReleasedMilestones',
  getMilestoneOutOfSight: 'x', getSubtasksOutOfSight: 'x', getTaskTypes: 'x', getMilestoneChoices: 'x', updateTaskPlan: ops.plan,
  createMilestone: vi.fn(), createTask: vi.fn(), takeOffMilestone: vi.fn(), takeOffSubtask: vi.fn(), addTasksToSprint: vi.fn(), setTaskFieldValue: vi.fn(), setTaskSchedule: vi.fn(),
}))
vi.mock('../../../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: null, isConnected: false }) }))
vi.mock('../task/CreateSubtask', () => ({ CreateSubtask: () => null }))
vi.mock('../task/QuickAdd', () => ({ QuickAdd: ({ to }: { to: { kind: string; start?: { id: string } } }) => <p>box: {to.kind} {to.start?.id ?? '-'}</p> }))

import type { RoadmapGroup } from '../../roadmapTypes'
import { OperationalList, type OperationalAsked } from '../item/OperationalList'
import type { OperationalList as List } from '../../operationalRead'
import { RoadmapView } from '../roadmap/RoadmapView'

const show = (at = '/roadmap', only?: string) => render(<MemoryRouter initialEntries={[at]}><RoadmapView projects={[listed()]} only={only} /></MemoryRouter>)
const group = (over: Partial<RoadmapGroup>): RoadmapGroup => ({ kind: 'project', project: BAKERY, sections: [], none: null, ...over })
const part = () => within(screen.getByRole('region', { name: 'Operational' }))

beforeEach(() => { ops.data = {}; ops.plan.mockReset().mockResolvedValue({}) })
afterEach(cleanup)

describe('the lane @SC-2605', () => {
  it('stands between the milestones and No milestone, in each view', () => {
    ops.data.getRoadmap = answer([group({ sections: [section(1)], operational: lane([3]), none: without([card(4)]) })], { covers: null })
    for (const view of ['', '?view=flow', '?view=timeline']) {
      const { unmount } = show(`/roadmap${view}`)
      expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent!.replace('⚑', ''))).toEqual(['Milestone 1', 'Operational', 'No milestone'])
      expect(part().getByRole('link', { name: 'Task 3' }).getAttribute('href')).toBe('/tasks/BAKE-3')
      unmount()
    }
  })

  it('says how many are open and since when, with no bar, and how each is', () => {
    ops.data.getRoadmap = answer([group({ operational: lane([74, 2], { open: 38, done: 212, rows: [operationalTask(74, { progress: { done: 1, total: 3 } }), operationalTask(2, { status: 'In progress', state: 'IN_PROGRESS' })] }) })])
    show()
    expect(part().getByText('38 open · oldest 74 days')).toBeTruthy()
    expect(part().queryByRole('img')).toBeNull()
    expect(part().getAllByRole('listitem').map(r => r.textContent)).toEqual(['BAKE-74Task 741 of 3 subtasks doneTo do74 days', 'BAKE-2Task 2In progress2 days'])
    expect(part().getByRole('link', { name: 'Show all 38, and 212 done' }).getAttribute('href')).toBe('/milestones/operational?project=BAKE')
  })

  it('opens its page at Done where nothing is open, and has no way there where the rows are all of it', () => {
    ops.data.getRoadmap = answer([group({ kind: 'all', project: undefined, operational: lane([], { done: 2 }) })])
    const { unmount } = show('/roadmap?group=date&from=BAKE')
    expect(part().getByText('Nothing open')).toBeTruthy()
    expect(part().getByRole('link', { name: 'Show 2 done' }).getAttribute('href')).toBe('/milestones/operational?from=BAKE&tab=done')
    unmount()
    ops.data.getRoadmap = answer([group({ operational: lane([1]) })])
    show()
    expect(part().getAllByRole('link')).toHaveLength(1)
  })

  it('is said on a card that another waits for, in Flow @SC-2607', () => {
    ops.data.getRoadmap = answer([group({ sections: [section(1, { cards: [card(4, { flow: { cards: [], elsewhere: [away(9, { title: 'Patch', where: 'operational', milestone: null, operational: true })], unseen: 0, holdsUp: [], holdsUpUnseen: 0 } })] })] })])
    show('/roadmap?view=flow')
    expect(within(screen.getByRole('button', { name: /Patch/ })).getByText('Operational')).toBeTruthy()
  })

  it('takes a card dragged to it, and adds to the project it is of', () => {
    ops.data.getRoadmap = answer([group({ sections: [section(1, { cards: [card(4)] })], operational: lane([1]) })])
    show()
    const dataTransfer = { types: ['application/x-agenthix-task'], getData: () => 't4', dropEffect: '' }
    fireEvent.drop(screen.getByRole('region', { name: 'Operational' }), { dataTransfer })
    expect(ops.plan).toHaveBeenCalledWith({ taskId: 't4', operational: true })
    fireEvent.click(part().getByRole('button', { name: 'Add an operational task' }))
    expect(part().getByText('box: operational p1')).toBeTruthy()
  })
})

describe('its page @SC-2606', () => {
  const list = (over: Partial<List> = {}): List => ({ tasks: [], left: 0, counts: { open: 2, done: 3 }, months: [], options: { statuses: [{ id: 'TODO:To do', name: 'To do', state: 'TODO' }], agents: [] }, ...over })
  const onAsk = vi.fn(), onTab = vi.fn(), onMore = vi.fn()
  const draw = (l: List, tab: 'open' | 'done' = 'open', asked: OperationalAsked = { text: '' }) =>
    render(<MemoryRouter><OperationalList list={l} tab={tab} onTab={onTab} asked={asked} onAsk={onAsk} onMore={onMore} /></MemoryRouter>)

  it('lists what is open, with both counts, and asks for more', () => {
    draw(list({ tasks: [operationalTask(9), operationalTask(1)], left: 40 }))
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Open 2', 'Done 3'])
    expect(within(screen.getByRole('list', { name: 'Open' })).getAllByRole('link').map(l => l.textContent)).toEqual(['Task 9', 'Task 1'])
    fireEvent.click(screen.getByRole('button', { name: 'Show more, 40 left' }))
    expect(onMore).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('tab', { name: 'Done 3' }))
    expect(onTab).toHaveBeenCalledWith('done')
  })

  it('lists what is done under its month, with how many that month had', () => {
    const done = (n: number, at: Date) => operationalTask(n, { state: 'DONE', status: 'Done', doneAt: at })
    draw(list({ tasks: [done(1, new Date(2027, 11, 14)), done(2, new Date(2027, 10, 28))], months: [{ month: '2027-12', count: 9 }, { month: '2027-11', count: 17 }] }), 'done')
    expect(screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual(['December 2027 · 9 done', 'November 2027 · 17 done'])
    expect(within(screen.getByRole('list', { name: 'November 2027' })).getByRole('link').textContent).toBe('Task 2')
    expect(screen.getByText('28 Nov')).toBeTruthy()
  })

  it('is searched and filtered, offers an agent only where there is one, and says when nothing matches or there is nothing', () => {
    const { unmount } = draw(list(), 'open', { text: 'x' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'TODO:To do' } })
    expect(onAsk).toHaveBeenLastCalledWith({ text: 'x', status: 'TODO:To do' })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'boxes' } })
    expect(onAsk).toHaveBeenLastCalledWith({ text: 'boxes' })
    expect(screen.queryByRole('combobox', { name: 'Agent' })).toBeNull()
    expect(screen.getByText('Nothing matches.')).toBeTruthy()
    unmount()
    draw(list())
    expect(screen.getByText('Nothing operational is open.')).toBeTruthy()
  })
})
