// @vitest-environment jsdom
/** The roadmap on screen (roadmap.md RD2 to RD7, RD9; access.md A14, A16). */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { card, listed, section, unopened, VANS } from '../../__tests__/roadmapFixtures'

const ops = vi.hoisted(() => ({ data: {} as Record<string, unknown>, errors: {} as Record<string, unknown>, asked: [] as [string, unknown][], plan: vi.fn(), create: vi.fn(), takeOff: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useAction: (a: unknown) => a,
  useQuery: (q: string, args?: { skip?: number }) => {
    ops.asked.push([q, args])
    const key = args?.skip ? `${q}:${args.skip}` : q
    return { data: ops.data[key], error: ops.errors[key] ?? null, dataUpdatedAt: Date.now(), refetch: vi.fn() }
  },
  getRoadmap: 'getRoadmap', getProjects: 'getProjects', getSubtasksOutOfSight: 'getSubtasksOutOfSight', takeOffSubtask: vi.fn(), getReleasedMilestones: 'getReleasedMilestones', getMilestoneOutOfSight: 'getMilestoneOutOfSight',
  updateTaskPlan: ops.plan, createMilestone: ops.create, takeOffMilestone: ops.takeOff,
}))

vi.mock('../../../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: null, isConnected: false }) }))

import { RoadmapView } from '../roadmap/RoadmapView'

const show = (props: Partial<React.ComponentProps<typeof RoadmapView>> = {}) => render(<MemoryRouter><RoadmapView projects={[listed()]} {...props} /></MemoryRouter>)
const roadmap = (sections: unknown[], released = 0) => { ops.data.getRoadmap = { sections, released } }
const part = (name: string) => within(screen.getByRole('region', { name }))

beforeEach(() => { ops.data = {}; ops.errors = {}; ops.asked = []; for (const f of [ops.plan, ops.create, ops.takeOff]) f.mockReset().mockResolvedValue({}) })
afterEach(cleanup)

describe('sections and cards', () => {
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

  it('gives one the person can’t open its name and date, no link, and says the count is their part', () => {
    roadmap([unopened(1, { cards: [card(4)] })])
    show()
    expect(part('Milestone 1').queryByRole('link', { name: 'Milestone 1' })).toBeNull()
    expect(part('Milestone 1').getByRole('img', { name: '1 of 3 done, your part' })).toBeTruthy()
  })

  it('folds a section, and a released one at first', () => {
    roadmap([section(1, { cards: [card(4)] })], 1)
    ops.data.getReleasedMilestones = { sections: [section(2, { milestone: { releasedAt: new Date('2031-01-01') }, cards: [card(5)] })], more: false }
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Fold Milestone 1' }))
    expect(screen.queryByText('Task 4')).toBeNull()
    expect(screen.queryByText('Task 5')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open Milestone 2' }))
    expect(screen.getByText('Task 5')).toBeTruthy()
  })
})

describe('released milestones, ten at a time', () => {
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

describe('dragging a card', () => {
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
    roadmap([section(1, { cards: [card(4)] }), section(2, { milestone: { releasedAt: new Date() } }), unopened(3)])
    show()
    await dragTo(/Task 4/, 'Milestone 1')
    expect(await dragTo(/Task 4/, 'Milestone 2')).toEqual({ taken: false })
    expect(await dragTo(/Task 4/, 'Milestone 3')).toEqual({ taken: false })
    expect(ops.plan).not.toHaveBeenCalled()
  })
  it('is only for who plans the card’s project', () => {
    roadmap([section(1, { cards: [card(4, { mayPlan: false })] })])
    show()
    expect(screen.getByRole('link', { name: /Task 4/ }).getAttribute('draggable')).toBe('false')
  })
  it('refused, says why and offers to try again', async () => {
    roadmap([section(1, { cards: [card(4)] }), section(2)])
    ops.plan.mockRejectedValueOnce(Object.assign(new Error('Milestone 2 has been released.'), { statusCode: 409 }))
    show()
    await dragTo(/Task 4/, 'Milestone 2')
    expect(await screen.findByText(/has been released/)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })) })
    expect(ops.plan).toHaveBeenCalledTimes(2)
  })
})

describe('adding a milestone', () => {
  const add = () => fireEvent.click(screen.getByRole('button', { name: 'Add milestone' }))

  it('is offered only to who plans here, and asks the project only on every project’s roadmap', async () => {
    roadmap([section(1)])
    const { unmount } = show({ projects: [listed({ myRole: 'VIEWER' })] })
    expect(screen.queryByRole('button', { name: 'Add milestone' })).toBeNull()
    unmount()
    show({ projects: [listed({ id: 'own', name: 'me', personalSpace: true, myRole: null }), listed(), listed(VANS)] })
    add()
    expect((screen.getByLabelText('Project') as HTMLSelectElement).value).toBe('p1')
    expect(within(screen.getByLabelText('Project')).getAllByRole('option').map(o => o.textContent)).toEqual(['Your space', 'Bakery', 'Delivery vans'])
    cleanup()
    show({ only: 'p2', projects: [listed(), listed(VANS)] })
    add()
    expect(screen.queryByLabelText('Project')).toBeNull()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Night shift ' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
    expect(ops.create).toHaveBeenCalledWith({ projectId: 'p2', name: 'Night shift', date: null })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('keeps what was typed when it is refused', async () => {
    roadmap([section(1)])
    ops.create.mockRejectedValueOnce(Object.assign(new Error('This project is closed.'), { statusCode: 403 }))
    show()
    add()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Night shift' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Night shift')
  })
})

describe('what is out of sight', () => {
  beforeEach(() => roadmap([section(1, { unseen: 2 })]))
  const open = () => fireEvent.click(screen.getByRole('button', { name: "2 in projects you can't see" }))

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

describe('the states', () => {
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
