// @vitest-environment jsdom
/** The roadmap on screen (roadmap.md RD2 to RD7, RD9; access.md A14, A16). */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { answer, BAKERY, byDate, card, listed, section, unopened, VANS, without } from '../../__tests__/roadmapFixtures'

// ui's icons come with a React of their own here: hq's is used for both.
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const ops = vi.hoisted(() => ({ data: {} as Record<string, unknown>, errors: {} as Record<string, unknown>, asked: [] as [string, unknown][], plan: vi.fn(), create: vi.fn(), takeOff: vi.fn(), task: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useAction: (a: unknown) => a,
  useQuery: (q: string, args?: { skip?: number }) => {
    ops.asked.push([q, args])
    const key = args?.skip ? `${q}:${args.skip}` : q
    return { data: ops.data[key], error: ops.errors[key] ?? null, dataUpdatedAt: Date.now(), refetch: vi.fn() }
  },
  getPins: 'getPins', getPanelList: 'getPanelList', getRoadmap: 'getRoadmap', getProjectSpaces: 'getProjectSpaces', getProjects: 'getProjects', getSubtasksOutOfSight: 'getSubtasksOutOfSight', takeOffSubtask: vi.fn(), getReleasedMilestones: 'getReleasedMilestones', getMilestoneOutOfSight: 'getMilestoneOutOfSight',
  updateTaskPlan: ops.plan, createMilestone: ops.create, takeOffMilestone: ops.takeOff, createTask: ops.task, getTaskTypes: 'getTaskTypes', getMilestoneChoices: 'getMilestoneChoices',
  setTaskSchedule: vi.fn(), addTasksToSprint: vi.fn(), setTaskFieldValue: vi.fn(),
}))

vi.mock('../../../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: null, isConnected: false }) }))

import type { AddTo } from '../task/addTo'
import type { RoadmapGroup, RoadmapSection } from '../../roadmapTypes'
import { RoadmapView } from '../roadmap/RoadmapView'

// The box and the whole form have tests of their own (adding.test.tsx).
vi.mock('../task/CreateSubtask', () => ({ CreateSubtask: () => null }))
vi.mock('../task/QuickAdd', () => ({
  QuickAdd: ({ to, onMade }: { to: AddTo; onMade: (id?: string) => void }) =>
    <button onClick={() => onMade('t9')}>box: {to.kind} {to.kind === 'milestone' ? to.milestone.id : '-'} start {(to.kind !== 'parent' && to.start?.id) || '-'}</button>,
}))

function Where() { return <output data-testid="where">{useLocation().search}</output> }
const where = () => decodeURIComponent(screen.getByTestId('where').textContent!)
const show = (props: Partial<React.ComponentProps<typeof RoadmapView>> = {}, at = '/roadmap') => render(<MemoryRouter initialEntries={[at]}><RoadmapView projects={[listed()]} {...props} /><Where /></MemoryRouter>)
const roadmap = (sections: RoadmapSection[], released = 0) => { ops.data.getRoadmap = answer(byDate(sections), { released }) }
const part = (name: string) => within(screen.getByRole('region', { name }))

beforeEach(() => { ops.data = {}; ops.errors = {}; ops.asked = []; for (const f of [ops.plan, ops.create, ops.takeOff, ops.task]) f.mockReset().mockResolvedValue({}) })
afterEach(cleanup)

describe('sections and cards @SC-2436', () => {
  it('draws a milestone with its count and its cards: type, key, status, count and why it is at risk', () => {
    roadmap([section(1, { cards: [card(4, { title: 'New oven', type: { name: 'Epic', kind: 'EPIC' }, progress: { done: 2, total: 5 }, atRisk: 'Due 3 days after Milestone 1' })] })])
    show()
    const s = part('Milestone 1')
    expect(s.getByRole('link', { name: 'Milestone 1' }).getAttribute('href')).toBe('/milestones/BAKE-101')
    expect(s.getByRole('img', { name: '1 of 3 done' })).toBeTruthy()
    const c = s.getByRole('link', { name: /New oven/ })
    expect(c.getAttribute('href')).toBe('/tasks/BAKE-4')
    for (const words of ['Epic', 'BAKE-4', 'To do', 'At risk']) expect(within(c).getByText(words)).toBeTruthy()
    expect(within(c).getByTitle('Due 3 days after Milestone 1')).toBeTruthy()
    expect(c.textContent).toContain('2 of 5')
  })

  it('colours a status by the state it is in, whatever it is called, and always says it @SC-2602', () => {
    roadmap([section(1, { cards: [card(4, { status: 'Backlog', state: 'BACKLOG' }), card(5), card(6, { status: 'Being baked', state: 'IN_PROGRESS' }), card(7, { status: 'Done', state: 'DONE' })] })])
    show()
    const look = (name: string) => within(part('Milestone 1').getByTitle(name)).queryByText(/./) ?? part('Milestone 1').getByTitle(name)
    for (const name of ['Backlog', 'To do']) expect(look(name).className).toContain('bg-chip')
    expect(look('Being baked').className).toContain('text-status-progress')
    expect(look('Done').className).toContain('text-status-done')
  })

  it('under No milestone has its total, and its ungrouped tasks as the last card, which opens the list of them @SC-2601', () => {
    const none = without([card(4)], { ungrouped: { done: 12, total: 415, atRisk: 0 }, total: { done: 18, total: 444, atRisk: 0 } })
    const links = () => part('No milestone').getAllByRole('link').map(l => l.getAttribute('href'))
    ops.data.getRoadmap = answer([{ kind: 'project', project: BAKERY, sections: [], none }])
    show()
    expect(part('No milestone').getByRole('img', { name: '18 of 444 done' })).toBeTruthy()
    expect(part('No milestone').getByTestId('ungrouped-card').textContent).toBe('Ungrouped tasks415 in no epic or initiative12 of 415 done')
    expect(links()).toEqual(['/tasks/BAKE-4', '/milestones/none?project=BAKE'])
    cleanup()
    ops.data.getRoadmap = answer(byDate([], none))
    show({}, '/roadmap?group=date&from=space:shops')
    expect(links()).toEqual(['/tasks/BAKE-4', '/milestones/none?from=space%3Ashops'])
    cleanup()
    // With no epic and no milestone at all, the tasks are still there.
    ops.data.getRoadmap = answer([{ kind: 'none', sections: [], none: without([], { ungrouped: { done: 0, total: 7, atRisk: 0 }, total: { done: 0, total: 7, atRisk: 0 } }) }])
    show({ only: 'p1' })
    expect(links()).toEqual(['/milestones/none?project=BAKE'])
    expect(screen.queryByText('Nothing has a milestone yet')).toBeNull()
  })

  it('gives one the person can’t open its name and date and the same total, a link that names nothing, and how much they can’t see as words alone', () => {
    roadmap([unopened(1, { cards: [card(4)], unseen: 2 })])
    show()
    expect(part('Milestone 1').getByRole('link', { name: 'Milestone 1' }).getAttribute('href')).toBe(`/milestones/${'a1'.padEnd(32, '0')}`)
    expect(part('Milestone 1').getByRole('img', { name: '1 of 3 done' })).toBeTruthy()
    expect(part('Milestone 1').getByText(/Another project · 4 May 2031 · 2 tasks you can't see/)).toBeTruthy()
    expect(part('Milestone 1').queryByRole('button', { name: /can't see/ })).toBeNull()
  })

  it('folds a section, and a released one at first', () => {
    roadmap([section(1, { cards: [card(4)] })], 1)
    ops.data.getReleasedMilestones = { sections: [section(2, { milestone: { released: true, releasedAt: new Date('2031-01-01') }, cards: [card(5)] })], more: false }
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Fold Milestone 1' }))
    expect(screen.queryByText('Task 4')).toBeNull()
    expect(screen.queryByText('Task 5')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open Milestone 2' }))
    expect(screen.getByText('Task 5')).toBeTruthy()
  })
})

describe('released milestones, ten at a time @SC-2436', () => {
  it('reads the next ten when asked, and keeps the roadmap when that read fails', () => {
    roadmap([section(1)], 14)
    ops.data.getReleasedMilestones = { sections: [section(2)], more: true }
    ops.errors['getReleasedMilestones:10'] = new Error('no')
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Show 4 more released' }))
    expect(ops.asked).toContainEqual(['getReleasedMilestones', { projectId: undefined, flow: false, skip: 10 }])
    expect(screen.getByText('The released milestones could not be read')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Milestone 1' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /more released/ })).toBeNull()
  })
  it('asks for none when there are none', () => {
    roadmap([section(1)])
    show()
    expect(ops.asked.some(([q]) => q === 'getReleasedMilestones')).toBe(false)
  })
})

describe('dragging a card @SC-2436', () => {
  const transfer = () => { const held = new Map<string, string>(); return { get types() { return [...held.keys()] }, setData: (k: string, v: string) => held.set(k, v), getData: (k: string) => held.get(k) ?? '', clearData: () => held.clear(), effectAllowed: '', dropEffect: '' } }
  const dragTo = async (from: RegExp, to: string) => {
    const dataTransfer = transfer()
    fireEvent.dragStart(screen.getByRole('link', { name: from }), { dataTransfer })
    const over = fireEvent.dragOver(screen.getByRole('region', { name: to }), { dataTransfer })
    await act(async () => { fireEvent.drop(screen.getByRole('region', { name: to }), { dataTransfer }) })
    return { taken: !over }
  }

  it('puts it on the milestone it is dropped on', async () => {
    roadmap([section(1, { cards: [card(4)] }), section(2)])
    show()
    expect(await dragTo(/Task 4/, 'Milestone 2')).toEqual({ taken: true })
    expect(ops.plan).toHaveBeenCalledWith({ taskId: 't4', milestoneId: 'm2' })
  })
  it('changes nothing on its own milestone, on one released, and on one the person can’t open', async () => {
    roadmap([section(1, { cards: [card(4)] }), section(2, { milestone: { released: true, releasedAt: new Date() } }), unopened(3)])
    show()
    await dragTo(/Task 4/, 'Milestone 1')
    expect(await dragTo(/Task 4/, 'Milestone 2')).toEqual({ taken: false })
    expect(await dragTo(/Task 4/, 'Milestone 3')).toEqual({ taken: false })
    expect(ops.plan).not.toHaveBeenCalled()
  })
  it('takes it off its milestone on No milestone, and says so where the milestone isn’t its own', async () => {
    ops.data.getRoadmap = answer(byDate([section(1, { cards: [card(4), card(5, { ownMilestone: false })] })], without([card(6)])))
    show()
    await dragTo(/Task 4/, 'No milestone')
    expect(ops.plan).toHaveBeenCalledWith({ taskId: 't4', milestoneId: null })
    await dragTo(/Task 6/, 'No milestone')
    await dragTo(/Task 5/, 'No milestone')
    expect(ops.plan).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/BAKE-5 takes its milestone from the task it is under/)).toBeTruthy()
  })
  it('is only for who plans the card’s project', () => {
    roadmap([section(1, { cards: [card(4, { mayPlan: false })] })])
    show()
    expect(screen.getByRole('link', { name: /Task 4/ }).getAttribute('draggable')).toBe('false')
  })
  it('refused, says why, with no Try again: it would be refused again', async () => {
    roadmap([section(1, { cards: [card(4)] }), section(2)])
    ops.plan.mockRejectedValueOnce(Object.assign(new Error('Milestone 2 has been released.'), { statusCode: 409 }))
    show()
    await dragTo(/Task 4/, 'Milestone 2')
    expect(await screen.findByText(/has been released/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
  it('with no answer from hq, says so and offers to try again', async () => {
    roadmap([section(1, { cards: [card(4)] }), section(2)])
    ops.plan.mockRejectedValueOnce(Object.assign(new Error('network'), { name: 'NetworkError' }))
    show()
    await dragTo(/Task 4/, 'Milestone 2')
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Try again' })) })
    expect(ops.plan).toHaveBeenCalledTimes(2)
  })
})

describe('+ New @SC-2470', () => {
  const choose = (what: string) => { fireEvent.click(screen.getByRole('button', { name: 'New' })); fireEvent.click(screen.getByRole('menuitem', { name: what })) }
  const own = { id: 'own', key: 'ME', name: 'me', personalSpace: true, myRole: null }
  const press = async (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })

  it('is offered only to who plans here, with a milestone, an epic and an initiative, and no ordinary task', () => {
    roadmap([section(1)])
    show({ projects: [listed({ myRole: 'VIEWER' })] })
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull()
    cleanup()
    show()
    fireEvent.click(screen.getByRole('button', { name: 'New' }))
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Milestone', 'Epic', 'Initiative'])
  })
  it('adds a milestone, asking the project only on every project’s roadmap, and keeps what was typed when refused', async () => {
    roadmap([section(1)])
    show({ projects: [listed(own), listed(), listed(VANS)] })
    choose('Milestone')
    expect((screen.getByLabelText('Project') as HTMLSelectElement).value).toBe('p1')
    expect(within(screen.getByLabelText('Project')).getAllByRole('option').map(o => o.textContent)).toEqual(['Your space', 'Bakery', 'Delivery vans'])
    cleanup()
    show({ only: 'p2', projects: [listed(), listed(VANS)] })
    choose('Milestone')
    expect(screen.queryByLabelText('Project')).toBeNull()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Night shift ' } })
    ops.create.mockRejectedValueOnce(Object.assign(new Error('This project is closed.'), { statusCode: 403 }))
    await press('Add')
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe(' Night shift ')
    ops.create.mockResolvedValue({ id: 'm9' })
    await press('Add')
    expect(ops.create).toHaveBeenLastCalledWith({ projectId: 'p2', name: 'Night shift', date: null })
    expect(screen.queryByRole('dialog')).toBeNull()
    // In sight whatever the filters say.
    expect(ops.asked.filter(([q]) => q === 'getRoadmap').at(-1)![1]).toMatchObject({ keep: ['m9'] })
  })
  it('adds an epic with its due date, of its own project’s type', async () => {
    roadmap([section(1)])
    ops.data.getTaskTypes = [{ id: 'ty1', projectId: 'p1', name: 'Big thing', kind: 'EPIC', icon: 'x', archivedAt: null, columns: [] }]
    ops.task.mockResolvedValue({ id: 't9', number: 9 })
    show()
    choose('Epic')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Second oven' } })
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '2031-05-01' } })
    await press('Add')
    expect(ops.task).toHaveBeenCalledWith({ projectId: 'p1', title: 'Second oven', priority: 'MEDIUM', typeId: 'ty1' })
    expect(ops.plan).toHaveBeenCalledWith({ taskId: 't9', planFinish: '2031-05-01' })
    expect(ops.asked.filter(([q]) => q === 'getRoadmap').at(-1)![1]).toMatchObject({ keep: ['t9'] })
  })
  it('carries on from an epic that was made when its date is refused, and never makes it twice', async () => {
    roadmap([section(1)])
    ops.data.getTaskTypes = [{ id: 'ty1', projectId: 'p1', name: 'Epic', kind: 'EPIC', icon: 'x', archivedAt: null, columns: [] }]
    ops.task.mockResolvedValue({ id: 't9', number: 9 })
    ops.plan.mockRejectedValueOnce(Object.assign(new Error('network'), { name: 'NetworkError' }))
    show()
    choose('Epic')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Second oven' } })
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '2031-05-01' } })
    await press('Add')
    expect(await screen.findByText(/The epic was added\./)).toBeTruthy()
    await press('Try again')
    expect(ops.task).toHaveBeenCalledTimes(1)
    expect(ops.plan).toHaveBeenCalledTimes(2)
  })
  it('says why where the project has none of that type', () => {
    roadmap([section(1)])
    ops.data.getTaskTypes = []
    show()
    choose('Initiative')
    expect(screen.getByText('Bakery has no initiatives: its type was archived.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('+ beside a milestone and No milestone @SC-2470', () => {
  const plus = (name: RegExp) => screen.queryByRole('button', { name })
  it('opens the box under its head, for whoever could add there; not on one released, out of sight or of a closed project', () => {
    ops.data.getRoadmap = answer(byDate([section(1), unopened(2), section(3, { milestone: { released: true } }), section(4, { milestone: { project: VANS } }), section(5, { milestone: { project: { id: 'p3', key: 'OLD', name: 'Old' } } })], without([card(4)])))
    show({ projects: [listed(), listed({ ...VANS, myRole: 'VIEWER' }), listed({ id: 'p3', key: 'OLD', name: 'Old', closedAt: '2030-01-01' })] })
    expect(screen.getAllByRole('button', { name: /^Add (to|an epic)/ }).map(b => b.getAttribute('aria-label'))).toEqual(['Add to Milestone 1', 'Add to Milestone 4', 'Add an epic with no milestone'])
    expect(screen.queryByText(/^box:/)).toBeNull()
    fireEvent.click(plus(/^Add to Milestone 1/)!)
    expect(part('Milestone 1').getByText('box: milestone m1 start -')).toBeTruthy()
    fireEvent.click(plus(/no milestone/)!)
    expect(part('No milestone').getByText('box: none - start -')).toBeTruthy()
    cleanup()
    show({ projects: [listed({ myRole: 'VIEWER' })] })
    expect(plus(/^Add/)).toBeNull()
  })
  it('starts in the section’s own project, and in one project’s roadmap in that project', () => {
    ops.data.getRoadmap = answer([{ kind: 'project', project: BAKERY, sections: [], none: without([card(4)]) }])
    show()
    fireEvent.click(plus(/no milestone/)!)
    expect(screen.getByText('box: none - start p1')).toBeTruthy()
    cleanup()
    ops.data.getRoadmap = answer([{ kind: 'others', sections: [section(2, { milestone: { project: VANS } })], none: null }])
    show({ only: 'p1', projects: [listed(), listed(VANS)] })
    fireEvent.click(plus(/^Add to Milestone 2/)!)
    expect(screen.getByText('box: milestone m2 start p1')).toBeTruthy()
  })
  it('keeps what it made in sight, in Flow too, whatever is chosen', () => {
    const flow = { cards: [], elsewhere: [], unseen: 0, holdsUp: [], holdsUpUnseen: 0 }
    ops.data.getRoadmap = answer(byDate([section(1, { cards: [card(8, { flow }), card(9, { flow })] })]))
    show({}, '/roadmap?view=flow&priority=HIGH')
    expect(screen.queryByText('Task 9')).toBeNull()
    fireEvent.click(plus(/^Add to Milestone 1/)!)
    fireEvent.click(screen.getByText(/^box:/))
    expect(ops.asked.filter(([q]) => q === 'getRoadmap').at(-1)![1]).toMatchObject({ priorities: ['HIGH'], keep: ['t9'] })
    expect(screen.getByText('Task 9')).toBeTruthy()
  })
})

describe('what is out of sight @SC-2436', () => {
  beforeEach(() => roadmap([section(1, { unseen: 2 })]))
  const open = () => fireEvent.click(screen.getByRole('button', { name: "2 tasks you can't see" }))

  it('says who added how many, and takes off one person’s after asking', async () => {
    ops.data.getMilestoneOutOfSight = { mayRemove: true, addedBy: [{ addedBy: 'agent', userId: null, name: 'An agent', count: 2, removable: true }] }
    show()
    open()
    expect(screen.getByText('An agent added 2')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove what An agent added' }))
    expect(ops.takeOff).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove what An agent added?' })).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(ops.takeOff).toHaveBeenCalledWith({ milestoneId: 'm1', addedBy: 'agent' }))
  })
  it('offers no Remove to who doesn’t plan here, nor of what came with a task in sight', () => {
    ops.data.getMilestoneOutOfSight = { mayRemove: false, addedBy: [{ addedBy: 'agent', userId: null, name: 'An agent', count: 2, removable: true }] }
    show()
    open()
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull()
    cleanup()
    ops.data.getMilestoneOutOfSight = { mayRemove: true, addedBy: [{ addedBy: 'agent', userId: null, name: 'An agent', count: 2, removable: false }] }
    show()
    open()
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull()
  })
})

describe('what a milestone says beside its cards @SC-2436', () => {
  it('its tasks in no card as one last card, which is no task, isn’t dragged and opens its page; and how many cards the filters hide', () => {
    roadmap([section(1, { cards: [card(4)], ungrouped: { done: 3, total: 10, atRisk: 2 }, hidden: 2 }), unopened(2, { ungrouped: { done: 0, total: 1, atRisk: 0 } })])
    show()
    const links = within(part('Milestone 1').getByRole('list')).getAllByRole('link')
    expect(links.map(l => l.getAttribute('href'))).toEqual(['/tasks/BAKE-4', '/milestones/BAKE-101#ungrouped'])
    expect(links[1]!.textContent).toBe('Ungrouped tasks10 in no epic or initiative2 at risk3 of 10 done')
    expect(links[1]!.getAttribute('draggable')).toBe('false')
    // A dashed edge means another milestone, and nothing else (RD8b).
    expect(links[1]!.className).not.toContain('border-dashed')
    expect(part('Milestone 1').getByText('2 cards hidden by the filters')).toBeTruthy()
    const hidden = part('Milestone 2').getByTestId('ungrouped-card')
    expect([hidden.textContent, hidden.getAttribute('href')]).toEqual(['Ungrouped tasks1 in no epic or initiative0 of 1 done', `/milestones/${'a2'.padEnd(32, '0')}#ungrouped`])
  })
  it('splits its count in one project’s roadmap', () => {
    roadmap([section(1, { split: { here: { done: 1, total: 1 }, others: { done: 0, total: 2 } } })])
    show({ only: 'p1' })
    expect(part('Milestone 1').getByText('this project 1 of 1, others 0 of 2')).toBeTruthy()
  })
})

describe('the groups @SC-2436', () => {
  const titles = () => screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)
  it('are each project in the panel’s order, then those out of sight; each folds', () => {
    const groups: RoadmapGroup[] = [
      { kind: 'unseen', sections: [unopened(3)], none: null }, { kind: 'project', project: VANS, sections: [section(2)], none: null },
      { kind: 'project', project: BAKERY, sections: [section(1, { cards: [card(4)] }), section(4)], none: without([card(7)]) },
    ]
    ops.data.getRoadmap = answer(groups)
    show({ projects: [listed(), listed(VANS)] })
    // Each with its tile's letter before it.
    expect(titles()).toEqual(['BBakery2 milestones', 'DDelivery vans1 milestone', "Projects you can't see1 milestone"])
    expect(part('Bakery').getByRole('region', { name: 'No milestone' }).textContent).toContain('Task 7')
    // Under its project's name, a milestone doesn't say it again.
    expect(part('Bakery').getAllByText(/4 May 2031/)[0]!.textContent).toBe('BAKE-101 · 4 May 2031')
    fireEvent.click(within(screen.getByRole('heading', { name: /Bakery/ })).getByRole('button'))
    expect(screen.queryByText('Task 4')).toBeNull()
  })
  it('in one project’s roadmap are its own, the others’ and what has none, with no Group by', () => {
    ops.data.getRoadmap = answer([{ kind: 'own', sections: [section(1)], none: null }, { kind: 'others', sections: [section(2, { milestone: { project: VANS } })], none: null }, { kind: 'none', sections: [], none: without([card(4)]) }])
    show({ only: 'p1' })
    expect(titles()).toEqual(['This project’s milestones', 'Other projects’ milestones', 'No milestone'])
    expect(part('Milestone 2').getByText(/Delivery vans/)).toBeTruthy()
    expect(screen.queryByRole('tab', { name: 'Date' })).toBeNull()
  })
  it('by date is asked for, and is in the address', () => {
    roadmap([section(1)])
    show()
    expect(ops.asked).toContainEqual(['getRoadmap', { projectId: undefined, flow: false, groupBy: 'project' }])
    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Date' }))
    expect(where()).toBe('?group=date')
    expect(ops.asked).toContainEqual(['getRoadmap', { projectId: undefined, flow: false, groupBy: 'date' }])
    expect(part('Milestone 1').getByText(/BAKE-101 · 4 May 2031 · Bakery/)).toBeTruthy()
  })
})

describe('the states @SC-2436', () => {
  it('empty, with Add milestone for who may', () => {
    roadmap([])
    show()
    expect(screen.getByText('Nothing has a milestone yet')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Add milestone' })).toHaveLength(1)
  })
  it('loading, and a failed read in its place, never as nothing there', () => {
    const { unmount } = show()
    expect(screen.getByText('Loading…')).toBeTruthy()
    unmount()
    ops.errors.getRoadmap = new Error('down')
    show()
    expect(screen.getByText('The roadmap could not be read')).toBeTruthy()
    expect(screen.queryByText('Nothing has a milestone yet')).toBeNull()
  })
})
