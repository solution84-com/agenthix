// @vitest-environment jsdom
/** A task's parent, milestone and what blocks it (tasks.md T3, T4; access.md A14, A17): how each is shown, searched, set and cleared. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown>, errors: {} as Record<string, unknown>, asked: [] as [string, unknown, { enabled?: boolean } | undefined][], plan: vi.fn(), add: vi.fn(), remove: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string, args: unknown, o?: { enabled?: boolean }) => { h.asked.push([op, args, o]); return { data: o?.enabled === false ? undefined : h.data[op], error: h.errors[op] ?? null, dataUpdatedAt: 0, refetch: vi.fn() } },
  useAction: (a: unknown) => a,
  findTasks: 'findTasks', getMilestoneChoices: 'getMilestoneChoices', getTaskBlockers: 'getTaskBlockers', updateTaskPlan: h.plan, addTaskBlocker: h.add, removeTaskBlocker: h.remove,
}))

import { BlockedByFact, MilestoneFact, ParentFact } from '../task/PlanFacts'

const WEB = { id: 'p1', key: 'WEB', name: 'Website' }, OPS = { id: 'p2', key: 'OPS', name: 'Operations' }
const task = { id: 't1', project: WEB }
const found = (id: string, key: string, title: string, project = WEB) => ({ id, key, title, type: { id: 'x', name: 'Epic', icon: 'epic', kind: 'EPIC' }, state: 'TODO', project, parent: null })
const choice = (id: string, name: string, project = WEB) => ({ id, key: `${project.key}-9`, name, date: '2027-03-14T00:00:00.000Z', project })
const change = (_: string, work: () => Promise<unknown>) => { void work() }
const draw = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)
const open = (label: RegExp) => { fireEvent.click(screen.getByRole('button', { name: label })); return screen.getByRole('combobox') }
const options = () => screen.queryAllByRole('option').map(o => o.textContent)

beforeEach(() => {
  for (const f of [h.plan, h.add, h.remove]) f.mockReset().mockResolvedValue({})
  h.asked = []; h.errors = {}
  h.data = { findTasks: [found('a', 'WEB-3', 'Pricing page'), found('b', 'OPS-12', 'Pay in three', OPS)], getMilestoneChoices: [choice('m1', 'Launch'), choice('m2', 'Beta', OPS)], getTaskBlockers: { blockers: [], unseen: 0 } }
})
afterEach(cleanup)

describe('Parent @SC-2447', () => {
  it('opens a search over what it may go under, sets the one chosen, and says what that tells its project’s people', () => {
    draw(<ParentFact task={task} change={change} parent={null} />)
    open(/^Parent: None/)
    expect(h.asked.at(-1)).toEqual(['findTasks', { as: 'parent', taskId: 't1', text: '' }, expect.objectContaining({ enabled: true })])
    expect(screen.getByText('People in Website will see its name and date.')).toBeTruthy()
    fireEvent.click(screen.getByRole('option', { name: /Pay in three/ }))
    expect(h.plan).toHaveBeenCalledWith({ taskId: 't1', parentId: 'b' })
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('searches once the typing stops, and by the keyboard takes the one marked', async () => {
    draw(<ParentFact task={task} change={change} parent={null} />)
    const search = open(/^Parent: None/)
    fireEvent.change(search, { target: { value: 'pay' } })
    await waitFor(() => expect(h.asked.at(-1)![1]).toMatchObject({ text: 'pay' }))
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(screen.getAllByRole('option').map(o => o.getAttribute('aria-selected'))).toEqual(['false', 'true'])
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(h.plan).toHaveBeenCalledWith({ taskId: 't1', parentId: 'b' })
  })

  it('closes with Escape, and gives the field its focus back', () => {
    draw(<ParentFact task={task} change={change} parent={null} />)
    fireEvent.keyDown(open(/^Parent/), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Parent/ }))
  })

  it('names one they can open by key with its link, and clears it at once', () => {
    draw(<ParentFact task={task} change={change} parent={{ id: 'a', key: 'WEB-3', name: 'Pricing page', date: null }} />)
    expect(screen.getByRole('link', { name: 'Open WEB-3' }).getAttribute('href')).toBe('/tasks/WEB-3')
    open(/^Parent: WEB-3 Pricing page/)
    expect(options()[0]).toBe('None')
    expect(options().join()).not.toContain('WEB-3')
    fireEvent.click(screen.getByRole('option', { name: 'None' }))
    expect(h.plan).toHaveBeenCalledWith({ taskId: 't1', parentId: null })
  })

  it('shows one they can’t open by name and date, with no key and no link, and asks before clearing what they couldn’t put back', () => {
    draw(<ParentFact task={task} change={change} parent={{ name: 'Pay in three', date: new Date('2027-01-20') }} />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('20 Jan 2027')).toBeTruthy()
    open(/^Parent: Pay in three/)
    fireEvent.click(screen.getByRole('option', { name: 'None' }))
    expect(h.plan).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Take it out' }))
    expect(h.plan).toHaveBeenCalledWith({ taskId: 't1', parentId: null })
  })

  it('is plain text for someone who may not plan, a link where it opens, and left out when there is none @T5a @SC-2491', () => {
    const { unmount } = draw(<ParentFact task={task} why="Planners and members change it" change={change} parent={null} />)
    expect(screen.queryByText('Parent')).toBeNull()
    unmount()
    draw(<ParentFact task={task} why="Planners and members change it" change={change} parent={{ id: 'a', key: 'WEB-3', name: 'Pricing page' } as never} />)
    expect(screen.queryByRole('button', { name: /^Parent/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'WEB-3 Pricing page' }).getAttribute('href')).toBe('/tasks/WEB-3')
  })

  it("one out of sight stays its name and date, with no link @A14 @SC-2491", () => {
    draw(<ParentFact task={task} why="Planners and members change it" change={change} parent={{ id: null, key: null, name: 'Pay in three', date: '2027-03-14T00:00:00.000Z' } as never} />)
    expect(screen.getByText('Pay in three')).toBeTruthy()
    expect(screen.getByText('14 Mar 2027')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('says the search could not be made, never that nothing matches', () => {
    h.data.findTasks = undefined
    h.errors.findTasks = new Error('network')
    draw(<ParentFact task={task} change={change} parent={null} />)
    open(/^Parent/)
    expect(screen.getByText('The tasks could not be read')).toBeTruthy()
    expect(screen.queryByText('No task matches.')).toBeNull()
  })
})

describe('Milestone @SC-2447', () => {
  it('says whose it takes, and choosing one gives the task its own', () => {
    draw(<MilestoneFact operational={false} task={task} change={change} milestone={{ id: 'm1', key: 'WEB-9', name: 'Launch', date: null, released: false }} from={{ key: 'OPS-12' }} />)
    expect(screen.getByText('From OPS-12')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open WEB-9' }).getAttribute('href')).toBe('/milestones/WEB-9')
    const search = open(/^Milestone: Launch/)
    expect(options()).toEqual([expect.stringContaining('Operational'), expect.stringContaining('Launch'), expect.stringContaining('Beta')])
    fireEvent.change(search, { target: { value: 'beta' } })
    expect(options()).toEqual(['Beta14 Mar 2027 · OPS-9 · Operations'])
    fireEvent.click(screen.getByRole('option'))
    expect(h.plan).toHaveBeenCalledWith({ taskId: 't1', milestoneId: 'm2' })
  })

  it('offers Operational above the milestones, also when it is typed, and choosing it takes the milestone off @SC-2603', () => {
    draw(<MilestoneFact operational={false} task={task} change={change} milestone={{ id: 'm1', key: 'WEB-9', name: 'Launch', date: null, released: false }} from={null} />)
    const search = open(/^Milestone: Launch/)
    expect(options().slice(0, 2)).toEqual(['None of its own', 'OperationalOutside the plan, done as needed'])
    fireEvent.change(search, { target: { value: 'oper' } })
    expect(options()[0]).toContain('Operational')
    fireEvent.click(screen.getByRole('option', { name: /^Operational/ }))
    expect(h.plan).toHaveBeenCalledWith({ taskId: 't1', operational: true })
  })

  it('says it is operational, by itself or from above, and takes it off at once', () => {
    const { unmount } = draw(<MilestoneFact operational task={task} change={change} milestone={null} from={{ key: 'OPS-12' }} />)
    expect(screen.getByRole('button', { name: 'Milestone: Operational' })).toBeTruthy()
    expect(screen.getByText('From OPS-12')).toBeTruthy()
    unmount()
    draw(<MilestoneFact operational task={task} change={change} milestone={null} from={null} />)
    open(/^Milestone: Operational/)
    expect(options().join()).not.toContain('Outside the plan')
    fireEvent.click(screen.getByRole('option', { name: 'None of its own' }))
    expect(h.plan).toHaveBeenCalledWith({ taskId: 't1', milestoneId: null })
  })

  it('is plain text of someone who may not plan it', () => {
    draw(<MilestoneFact operational why="Planners and members change it" task={task} change={change} milestone={null} from={null} />)
    expect(screen.getByText('Operational')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it("can't be changed once released: its name, opening its page, which says why @SC-2428 @T5b @SC-2492", () => {
    draw(<MilestoneFact operational={false} task={task} change={change} milestone={{ id: 'm1', key: 'WEB-9', name: 'Launch', date: null, released: true }} from={null} />)
    expect(screen.queryByRole('button', { name: /^Milestone/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Launch' }).getAttribute('href')).toBe('/milestones/WEB-9')
  })
  it('names nothing of a task above that they can’t open', () => {
    draw(<MilestoneFact operational={false} task={task} change={change} milestone={{ name: 'Launch', date: new Date('2027-03-14'), released: false }} from={{ key: null }} />)
    expect(screen.getByText('From a task above it')).toBeTruthy()
    expect(screen.getByText('14 Mar 2027')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('is its name as text for someone who may not plan, opening it where they can, and says whose it takes @T5a @SC-2491', () => {
    draw(<MilestoneFact operational={false} task={task} why="Planners and members change it" change={change} milestone={{ id: 'm1', key: 'WEB-9', name: 'Launch', date: null, released: false }} from={{ key: 'OPS-12' }} />)
    expect(screen.queryByRole('button', { name: /^Milestone/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Launch' }).getAttribute('href')).toBe('/milestones/WEB-9')
    expect(screen.getByText('From OPS-12')).toBeTruthy()
  })

  it('is left out for someone who may not plan when it has none @T5a @SC-2491', () => {
    draw(<MilestoneFact operational={false} task={task} why="Planners and members change it" change={change} milestone={null} from={null} />)
    expect(screen.queryByText('Milestone')).toBeNull()
  })

  it('takes the task off its own', () => {
    draw(<MilestoneFact operational={false} task={task} change={change} milestone={{ id: 'm1', key: 'WEB-9', name: 'Launch', date: null, released: false }} from={null} />)
    open(/^Milestone: Launch/)
    fireEvent.click(screen.getByRole('option', { name: 'None of its own' }))
    expect(h.plan).toHaveBeenCalledWith({ taskId: 't1', milestoneId: null })
  })
})

describe('Blocked by @SC-2447', () => {
  it('lists each with a way to take it off, and those out of sight as a number, asked about first', () => {
    h.data.getTaskBlockers = { blockers: [{ id: 'a', key: 'WEB-3', title: 'Pricing page', state: 'DONE', due: null, project: WEB }], unseen: 1 }
    draw(<BlockedByFact task={task} change={change} />)
    expect(screen.getByRole('link', { name: 'WEB-3 Pricing page' }).className).toContain('line-through')
    expect(screen.getByText("1 in a project you can't see")).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Not blocked by WEB-3' }))
    expect(h.remove).toHaveBeenCalledWith({ taskId: 't1', blockedById: 'a' })
    fireEvent.click(screen.getByRole('button', { name: "Not blocked by the one you can't see" }))
    expect(h.remove).toHaveBeenCalledTimes(1)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))
    expect(h.remove).toHaveBeenLastCalledWith({ taskId: 't1', outOfSight: true })
  })

  it('adds one more from the search, which leaves out those it waits on already', () => {
    h.data.getTaskBlockers = { blockers: [{ id: 'a', key: 'WEB-3', title: 'Pricing page', state: 'TODO', due: null, project: WEB }], unseen: 0 }
    draw(<BlockedByFact task={task} change={change} />)
    open(/^Blocked by: Add another…/)
    expect(options()).toEqual([expect.stringContaining('Pay in three')])
    fireEvent.click(screen.getByRole('option'))
    expect(h.add).toHaveBeenCalledWith({ taskId: 't1', blockedById: 'b' })
  })

  it('keeps a search that is open when the person may no longer plan', () => {
    h.data.getTaskBlockers = { blockers: [{ id: 'a', key: 'WEB-3', title: 'Pricing page', state: 'TODO', due: null, project: WEB }], unseen: 0 }
    const view = draw(<BlockedByFact task={task} change={change} />)
    fireEvent.change(open(/^Blocked by/), { target: { value: 'pay' } })
    view.rerender(<MemoryRouter><BlockedByFact task={task} change={change} why="Planners and members change it" /></MemoryRouter>)
    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('pay')
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' })
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('is left out for someone who may not plan when it waits on nothing @T5a @SC-2491', () => {
    draw(<BlockedByFact task={task} why="Planners and members change it" change={change} />)
    expect(screen.queryByText('Blocked by')).toBeNull()
  })

  it('has no way to change it for someone who may not plan', () => {
    h.data.getTaskBlockers = { blockers: [{ id: 'a', key: 'WEB-3', title: 'Pricing page', state: 'TODO', due: null, project: WEB }], unseen: 1 }
    draw(<BlockedByFact task={task} why="Planners and members change it" change={change} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
