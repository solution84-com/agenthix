// @vitest-environment jsdom
/** A milestone's page (roadmap.md RD10, RD11; records.md RM13; access.md A14, A16), and its Activity in words. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { MilestoneActivityRow } from '../../milestoneActivityRead'
import type { MilestonePage as Milestone } from '../../milestoneReads'
import { BAKERY, card, VANS } from '../../__tests__/roadmapFixtures'

const ops = vi.hoisted(() => {
  const fn = () => vi.fn((_args?: unknown): Promise<unknown> => Promise.resolve({}))
  return { role: 'PLANNER', activity: undefined as unknown, earlier: fn(), update: fn(), release: fn(), reopen: fn(), remove: fn(), takeOff: fn(), plan: fn(), said: [] as string[] }
})
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: null, isConnected: false }) }))
vi.mock('../../../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))
vi.mock('wasp/client/operations', () => ({
  useAction: (a: unknown) => a,
  useQuery: (q: string) => ({ data: q === 'getProjects' ? [{ ...BAKERY, isMember: true, myRole: ops.role }] : q === 'getRoleToAsk' ? { role: ops.role === 'VIEWER' ? 'VIEWER' : null, closed: false, admins: [{ userId: 'u9', name: 'Ines' }] } : ops.activity, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn() }),
  getProjects: 'getProjects', getRoleToAsk: 'getRoleToAsk', getSubtasksOutOfSight: 'getSubtasksOutOfSight', takeOffSubtask: vi.fn(), getMilestoneActivity: ops.earlier, getMilestoneOutOfSight: 'getMilestoneOutOfSight',
  updateMilestone: ops.update, releaseMilestone: ops.release, reopenMilestone: ops.reopen, deleteMilestone: ops.remove, takeOffMilestone: ops.takeOff, updateTaskPlan: ops.plan, findTasks: 'findTasks',
}))
// The shared library's icons come with its own copy of React; here they take hq's.
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
vi.mock('@agenthix/ui/attention', async (real) => ({ ...await real<object>(), toast: (words: string) => { ops.said.push(words) } }))
vi.mock('../../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))

const places = vi.hoisted(() => ({ list: [] as unknown[] }))
vi.mock('../../../pages/NewTaskInMenu', () => ({ usePlacesFor: () => places.list }))
vi.mock('../task/QuickAdd', () => ({ QuickAdd: ({ to }: { to: { kind: string; milestone: { id: string } } }) => <div>adds to the {to.kind} {to.milestone.id}</div> }))

import { milestoneActivityLines } from '../../milestoneActivityWords'
import { MilestoneElsewherePage } from '../item/MilestoneElsewherePage'
import { deleteWords, MilestonePage, releaseWords } from '../item/MilestonePage'

const inIt = (n: number, over: Partial<Milestone['tasks']['cards'][number]> = {}) => ({ ...card(n), mayTakeOff: false, parent: null, ...over })
const TASK = { name: 'Task', kind: 'TASK' as const }
const loose = (n: number, over: Partial<Milestone['tasks']['cards'][number]> = {}) => inIt(n, { type: TASK, ...over })
const NONE = { done: 0, total: 0, atRisk: 0 }
const milestone = (over: Partial<Milestone> = {}): Milestone => ({
  id: 'm1', key: 'BAKE-101', number: 101, name: 'Second shop opens', description: 'The doors open.', date: new Date('2031-05-04'), releasedAt: null, createdAt: new Date('2031-01-01'),
  project: BAKERY, releasedBy: null, total: { done: 1, total: 3, atRisk: 0 }, unseen: 0, mayPlan: true, closed: false, tasks: { cards: [inIt(4, { mayTakeOff: true }), inIt(5)], ungrouped: [] }, ungroupedTasks: NONE, ...over,
})
const row = (over: Partial<MilestoneActivityRow>): MilestoneActivityRow => ({ id: 'a1', kind: 'CREATED', by: 'person', name: 'Ines', task: null, tasks: 0, detail: {}, createdAt: new Date(), ...over })
const deleted = vi.fn()
const show = (over: Partial<Milestone> = {}) => render(<MemoryRouter><MilestonePage milestone={milestone(over)} refreshMs={1000} onDeleted={deleted} /></MemoryRouter>)
const press = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const choose = (name: string) => act(async () => { fireEvent.click(screen.getByRole('menuitem', { name })) })
const inDialog = (name: string) => within(screen.getByRole('dialog', { name }))

beforeEach(() => { ops.activity = { rows: [row({})], more: false }; deleted.mockReset(); for (const f of [ops.earlier, ops.update, ops.release, ops.reopen, ops.remove, ops.takeOff, ops.plan]) f.mockReset().mockResolvedValue({}) })
afterEach(cleanup)

describe('for who plans its project @SC-2438', () => {
  it('changes its name and its date in place, and takes its date off', async () => {
    show()
    await press('Name: Second shop opens. Edit')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Third shop opens' } })
    await press('Save')
    expect(ops.update).toHaveBeenLastCalledWith({ milestoneId: 'm1', name: 'Third shop opens' })
    await act(async () => { fireEvent.change(screen.getByLabelText('Date'), { target: { value: '' } }) })
    expect(ops.update).toHaveBeenLastCalledWith({ milestoneId: 'm1', date: null })
  })
  it('asks before it releases, and says what stays', async () => {
    show()
    await press('Release')
    expect(ops.release).not.toHaveBeenCalled()
    const dialog = inDialog('Release Second shop opens?')
    expect(dialog.getByText('1 of 3 tasks are done. They stay as they are.')).toBeTruthy()
    await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Release' })) })
    expect(ops.release).toHaveBeenCalledWith({ milestoneId: 'm1' })
  })
  it('takes off a task put on it, and not one that takes it from what it is under', async () => {
    show()
    expect(screen.queryByRole('button', { name: 'BAKE-5: more' })).toBeNull()
    await press('BAKE-4: more')
    await choose('Remove from BAKE-101')
    expect(ops.takeOff).toHaveBeenCalledWith({ milestoneId: 'm1', taskId: 't4' })
  })
  it('asks first where they couldn’t put it back', async () => {
    show({ tasks: { cards: [inIt(4, { mayPlan: false, project: VANS, mayTakeOff: true })], ungrouped: [] } })
    await press('BAKE-4: more')
    await choose('Remove from BAKE-101')
    expect(ops.takeOff).not.toHaveBeenCalled()
    const dialog = inDialog('Remove BAKE-4 from Second shop opens?')
    expect(dialog.getByText(/It stays as it is in Delivery vans/)).toBeTruthy()
    await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Remove' })) })
    expect(ops.takeOff).toHaveBeenCalledWith({ milestoneId: 'm1', taskId: 't4' })
  })
  it('says how many are in it before it is deleted, then leaves', async () => {
    show()
    await press('More actions')
    await choose('Delete…')
    const dialog = inDialog('Delete Second shop opens?')
    expect(dialog.getByText(/3 tasks are in it\. They stay in their projects/)).toBeTruthy()
    await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Delete milestone' })) })
    expect(ops.remove).toHaveBeenCalledWith({ milestoneId: 'm1' })
    expect(deleted).toHaveBeenCalled()
  })
  it('stays, saying why, when a change is refused', async () => {
    ops.remove.mockRejectedValueOnce(Object.assign(new Error('Second shop opens has been released.'), { statusCode: 409 }))
    show()
    await press('More actions')
    await choose('Delete…')
    await act(async () => { fireEvent.click(inDialog('Delete Second shop opens?').getByRole('button', { name: 'Delete milestone' })) })
    expect(screen.getByText(/has been released/)).toBeTruthy()
    expect(deleted).not.toHaveBeenCalled()
  })
})

describe('once released @SC-2438', () => {
  const released = { releasedAt: new Date('2031-05-05T12:00:00Z'), releasedBy: { userId: 'u1', name: 'Ines' }, tasks: { cards: [inIt(4)], ungrouped: [] } }
  it('is read-only, says so once with what to do, says who released it, and may be reopened @T5a @SC-2491', async () => {
    show(released)
    expect(screen.queryByRole('button', { name: /Edit/ })).toBeNull()
    expect(screen.getByRole('note').textContent).toBe('Second shop opens is released: reopen it to change it.')
    expect(screen.queryByLabelText('Date')).toBeNull()
    expect(screen.getByText('4 May 2031')).toBeTruthy()
    expect(screen.getByText('5 May 2031 by Ines')).toBeTruthy()
    await press('Reopen')
    expect(ops.reopen).toHaveBeenCalledWith({ milestoneId: 'm1' })
  })
  it('offers no Delete until it is reopened @T5b @SC-2492', async () => {
    show(released)
    await press('More actions')
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Copy link'])
  })
})

describe('for who only sees it @SC-2438', () => {
  beforeEach(() => { ops.role = 'VIEWER' })
  afterEach(() => { ops.role = 'PLANNER' })
  it('has Copy link and nothing to change, its date as text, and says once why @T5a @SC-2491', async () => {
    show({ mayPlan: false, tasks: { cards: [inIt(4)], ungrouped: [] } })
    for (const name of ['Release', 'Reopen', /Edit/]) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.queryByLabelText('Date')).toBeNull()
    expect(screen.getByText('4 May 2031')).toBeTruthy()
    expect(screen.getByRole('note').textContent).toMatch(/^You’re a Viewer in .*To plan here too, ask a project admin to make you a Planner: Ines\.$/)
    await press('More actions')
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Copy link'])
  })
  it('says what is in it and out of sight', () => {
    show({ mayPlan: false, tasks: { cards: [], ungrouped: [] }, unseen: 3 })
    expect(screen.getByRole('button', { name: "3 tasks you can't see" })).toBeTruthy()
    expect(screen.getByText("Everything in it is in projects you can't see.")).toBeTruthy()
  })
})

describe('the words @SC-2438', () => {
  it('count one as one', () => {
    expect(releaseWords({ done: 1, total: 1 })).toBe('1 of 1 task is done. It stays as it is.')
    expect(releaseWords({ done: 0, total: 0 })).toBe('Nothing is in it.')
    expect(deleteWords(0)).toBe("Nothing is in it. This can't be undone.")
  })
  it('say what happened, by whom, and name nothing out of sight', () => {
    const said = (over: Partial<MilestoneActivityRow>) => milestoneActivityLines([row(over)])[0]!.text
    expect(said({})).toBe('Ines created it')
    expect(said({ kind: 'EDITED', detail: { fields: ['name'], name: { from: 'A', to: 'B' } } })).toBe('Ines renamed it from “A” to “B”')
    expect(said({ kind: 'EDITED', detail: { fields: ['date'], date: { from: null, to: '2031-05-04' } } })).toBe('Ines set its date to 4 May 2031')
    expect(said({ kind: 'EDITED', detail: { fields: ['date'], date: { from: '2031-05-04', to: '2031-06-01' } } })).toBe('Ines moved its date from 4 May 2031 to 1 Jun 2031')
    expect(said({ kind: 'EDITED', detail: { fields: ['date'], date: { from: '2031-05-04', to: null } } })).toBe('Ines took off its date, 4 May 2031')
    expect(said({ kind: 'EDITED', detail: { fields: ['date', 'description'], date: { from: null, to: '2031-05-04' } } })).toBe('Ines changed its date and its description')
    expect(said({ kind: 'TASK_ADDED', tasks: 1, task: { id: 't4', key: 'BAKE-4', title: 'New oven' }, name: 'You' })).toBe('You added BAKE-4 New oven')
    expect(said({ kind: 'TASK_TAKEN_OFF', tasks: 4 })).toBe("Ines removed 4 tasks you can't see")
    expect(said({ kind: 'TASK_ADDED', tasks: 1, by: 'agent', name: null })).toBe("An agent added a task you can't see")
    expect(said({ kind: 'RELEASED', by: 'hq', name: null })).toBe('HQ released it')
  })
})

describe('earlier activity @SC-2438', () => {
  it('is read from the last line shown, under what is there', async () => {
    ops.activity = { rows: [row({ id: 'a9', kind: 'RELEASED' })], more: true }
    ops.earlier.mockResolvedValue({ rows: [row({ id: 'a1' })], more: false })
    show()
    await press('Show earlier activity')
    expect(ops.earlier).toHaveBeenCalledWith({ milestoneId: 'm1', before: 'a9' })
    expect(screen.getAllByTestId('activity-line').map(l => l.textContent)).toEqual([expect.stringContaining('Ines released it'), expect.stringContaining('Ines created it')])
    expect(screen.queryByRole('button', { name: 'Show earlier activity' })).toBeNull()
  })
})

describe('one in a project they can’t see @SC-2467', () => {
  const elsewhere = (over = {}) => render(<MemoryRouter><MilestoneElsewherePage milestone={{ opensAs: null, name: 'Spring sale', date: '2031-05-04', released: false, total: { done: 6, total: 23, atRisk: 1 }, unseen: 2, tasks: { cards: [card(4)], ungrouped: [] }, ungroupedTasks: NONE, ...over }} /></MemoryRouter>)
  it('says where it is not, its total, the tasks they see and how many they can’t; and has nothing to press but a task', () => {
    elsewhere()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Spring sale')
    for (const words of ["This milestone is in a project you can't see.", '6 of 23 tasks done', "2 tasks you can't see", '4 May 2031']) expect(screen.getByText(words)).toBeTruthy()
    expect(screen.getAllByRole('link').map(l => l.getAttribute('href'))).toEqual(['/tasks/BAKE-4'])
    // The list's fold, and that of Details on a narrow screen, are the buttons there are.
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Epics and initiatives', 'Details· 4 May 2031'])
    expect(screen.queryByRole('region', { name: 'Activity' })).toBeNull()
  })
  it('says that it is released, and not when', () => {
    elsewhere({ released: true, date: null })
    expect(screen.getByText('Released')).toBeTruthy()
    expect(screen.getByText('No date')).toBeTruthy()
  })
})

describe('adding to it @SC-2469', () => {
  const box = () => screen.queryByText('adds to the milestone m1')
  it('is for whoever sees it and plans somewhere, and not on a released one or in a closed project', () => {
    places.list = [VANS]
    show({ mayPlan: false })
    expect(box()).toBeTruthy()
    for (const over of [{ releasedAt: new Date() }, { closed: true }]) {
      cleanup()
      show(over)
      expect(box()).toBeNull()
    }
    cleanup()
    places.list = []
    show({ mayPlan: false })
    expect(box()).toBeNull()
  })
  it('stands under an empty one’s words', () => {
    places.list = [VANS]
    show({ tasks: { cards: [], ungrouped: [] }, total: { done: 0, total: 0, atRisk: 0 } })
    expect(screen.getByText('Nothing in it yet.')).toBeTruthy()
    expect(box()).toBeTruthy()
  })
})

describe('its two lists @SC-2486', () => {
  const two = { tasks: { cards: [inIt(4), inIt(5, { state: 'DONE' })], ungrouped: [loose(6), loose(7, { state: 'DONE' })] }, ungroupedTasks: { done: 1, total: 3, atRisk: 0 } }
  const rows = (list: string) => within(screen.getByRole('region', { name: list })).queryAllByRole('link').map(l => l.textContent)
  const at = (hash: string, over: Partial<Milestone> = two) => render(<MemoryRouter initialEntries={[`/milestones/BAKE-101${hash}`]}><MilestonePage milestone={milestone(over)} refreshMs={1000} onDeleted={deleted} /></MemoryRouter>)
  it('are its epics and initiatives, then its ungrouped tasks, each saying how many are done, and each folds', async () => {
    show(two)
    expect([rows('Epics and initiatives'), rows('Ungrouped tasks')]).toEqual([['Task 4', 'Task 5'], ['Task 6', 'Task 7']])
    for (const said of ['2 · 1 done', '3 in no epic or initiative · 1 done']) expect(screen.getByText(said)).toBeTruthy()
    await press('Epics and initiatives')
    expect([rows('Epics and initiatives'), rows('Ungrouped tasks')]).toEqual([[], ['Task 6', 'Task 7']])
  })
  it('are only those with something in them, and the box to add stands once, after both', () => {
    places.list = [VANS]
    show(two)
    const box = screen.getByText('adds to the milestone m1')
    expect(screen.getByRole('region', { name: 'Ungrouped tasks' }).compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Ungrouped tasks' })).queryByText(/^adds to/)).toBeNull()
    cleanup()
    show()
    expect(screen.queryByRole('region', { name: 'Ungrouped tasks' })).toBeNull()
  })
  it('open at the second, with the keyboard on its heading, only when the address says so and only as the page is come to', () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    at('')
    expect([document.activeElement, scrolled.mock.calls.length]).toEqual([document.body, 0])
    cleanup()
    const { rerender } = at('#ungrouped')
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Ungrouped tasks' }))
    expect(scrolled).toHaveBeenCalledTimes(1)
    const button = screen.getByRole('button', { name: 'Epics and initiatives' })
    button.focus()
    rerender(<MemoryRouter><MilestonePage milestone={milestone({ ...two })} refreshMs={1000} onDeleted={deleted} /></MemoryRouter>)
    expect(document.activeElement).toBe(button)
    cleanup()
    // Nothing is ungrouped any more: the page opens at its top.
    at('#ungrouped', {})
    expect(document.activeElement).toBe(document.body)
  })
  it('are the same two where its project is out of sight, with nothing to tick @SC-2467', () => {
    places.list = [BAKERY]
    render(<MemoryRouter><MilestoneElsewherePage milestone={{ opensAs: null, name: 'Spring sale', date: null, released: false, total: { done: 0, total: 9, atRisk: 0 }, unseen: 5, tasks: { cards: [card(4)], ungrouped: [card(6, { type: TASK })] }, ungroupedTasks: { done: 0, total: 1, atRisk: 0 } }} /></MemoryRouter>)
    expect([rows('Epics and initiatives'), rows('Ungrouped tasks')]).toEqual([['Task 4'], ['Task 6']])
    expect(screen.queryAllByRole('checkbox')).toEqual([])
  })
})

describe('grouping its ungrouped tasks @SC-2487', () => {
  const tasks = { cards: [inIt(4), inIt(5, { project: VANS })], ungrouped: [loose(6), loose(7, { project: VANS }), loose(8, { mayPlan: false })] }
  const boxes = () => screen.queryAllByRole('checkbox').map(b => b.getAttribute('aria-label'))
  const tick = (title: string) => act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: `Select ${title}` })) })
  const setTo = async (parent: string) => {
    await press('Set parent…')
    const dialog = within(screen.getByRole('dialog', { name: /^Set the parent of/ }))
    await act(async () => { fireEvent.click(dialog.getByRole('radio', { name: new RegExp(parent) })) })
    await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Set parent' })) })
  }
  beforeEach(() => { places.list = [BAKERY, VANS]; ops.said = [] })
  it('ticks those alone, of projects they plan in, and none on a released milestone', () => {
    show({ tasks })
    expect(boxes()).toEqual(['Select Task 6', 'Select Task 7'])
    cleanup()
    // What is private and what others read stay apart: only projects of the milestone's own side are offered (A15).
    places.list = [BAKERY]
    show({ tasks })
    expect(boxes()).toEqual(['Select Task 6'])
    cleanup()
    places.list = [BAKERY, VANS]
    show({ tasks, releasedAt: new Date() })
    expect(boxes()).toEqual([])
  })
  it('offers one action once any is ticked, with this milestone’s epics and initiatives first', async () => {
    show({ tasks })
    expect(screen.queryByRole('button', { name: 'Set parent…' })).toBeNull()
    await tick('Task 6')
    await tick('Task 7')
    expect(screen.getByRole('toolbar', { name: '2 selected' })).toBeTruthy()
    // Marked, so the type's pill, whose fill is the row's own, takes another.
    expect(screen.getAllByRole('listitem').filter(r => r.hasAttribute('data-ticked'))).toHaveLength(2)
    await press('Set parent…')
    expect(within(screen.getByRole('dialog', { name: 'Set the parent of 2 tasks' })).getAllByRole('radio')).toHaveLength(2)
    await press('Cancel')
    await press('Clear')
    expect(screen.queryByRole('toolbar')).toBeNull()
  })
  it('puts each under the one chosen, and says which it couldn’t, leaving those ticked', async () => {
    ops.plan.mockImplementation(args => ((args as { taskId: string }).taskId === 't7' ? Promise.reject(Object.assign(new Error('Tasks can be 8 levels deep. Nothing was changed.'), { statusCode: 409 })) : Promise.resolve({})))
    show({ tasks })
    await tick('Task 6')
    await tick('Task 7')
    await setTo('Task 4')
    expect(ops.plan.mock.calls.map(c => c[0])).toEqual([{ taskId: 't6', parentId: 't4' }, { taskId: 't7', parentId: 't4' }])
    expect(screen.getByText('1 of 2 tasks were put under the parent; BAKE-7 was not. Tasks can be 8 levels deep. They are still ticked.')).toBeTruthy()
    expect(screen.getByRole('toolbar', { name: '1 selected' })).toBeTruthy()
    // The list shows what moved, so nothing more is said.
    expect(ops.said).toEqual([])
  })
  it('says so where the list may not show it', async () => {
    show({ tasks })
    await tick('Task 6')
    await setTo('No parent')
    expect(ops.said).toEqual(['Parent removed'])
  })
})
