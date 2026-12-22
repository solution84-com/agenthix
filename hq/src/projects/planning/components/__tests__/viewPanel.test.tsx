// @vitest-environment jsdom
/** The roadmap's View panel on screen (roadmap.md RD5a to RD5c, RD9). */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { answer, BAKERY, byDate, card, listed, section, VANS } from '../../__tests__/roadmapFixtures'

vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const ops = vi.hoisted(() => ({ data: {} as Record<string, unknown>, errors: {} as Record<string, unknown>, asked: [] as [string, unknown][] }))
vi.mock('wasp/client/operations', () => ({
  useAction: (a: unknown) => a,
  useQuery: (q: string, args?: unknown) => { ops.asked.push([q, args]); return { data: ops.data[q], error: ops.errors[q] ?? null, dataUpdatedAt: Date.now(), refetch: vi.fn() } },
  getRoadmap: 'getRoadmap', getProjectSpaces: 'getProjectSpaces', getPins: 'getPins', getPanelList: 'getPanelList', getProjects: 'getProjects', getReleasedMilestones: 'getReleasedMilestones', getMilestoneOutOfSight: 'getMilestoneOutOfSight', getSubtasksOutOfSight: 'getSubtasksOutOfSight',
  updateTaskPlan: vi.fn(), createMilestone: vi.fn(), takeOffMilestone: vi.fn(), takeOffSubtask: vi.fn(), createTask: vi.fn(), getTaskTypes: 'getTaskTypes', getMilestoneChoices: 'getMilestoneChoices', setTaskSchedule: vi.fn(), addTasksToSprint: vi.fn(), setTaskFieldValue: vi.fn(),
}))
vi.mock('../../../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: null, isConnected: false }) }))
vi.mock('../task/CreateSubtask', () => ({ CreateSubtask: () => null }))
vi.mock('../task/QuickAdd', () => ({ QuickAdd: () => null }))

import { RoadmapView } from '../roadmap/RoadmapView'

/** The window's width, and the room the roadmap and the panel share. */
let frame = 1100
let resized: (() => void)[] = []
const wide = (px: number) => act(() => { frame = px; for (const told of resized) told() })
const windowIs = (px: number) => { Object.defineProperty(window, 'innerWidth', { value: px, configurable: true, writable: true }) }

function Where() { return <output data-testid="where">{useLocation().search}</output> }
const where = () => decodeURIComponent(screen.getByTestId('where').textContent!)
const show = (props: Partial<React.ComponentProps<typeof RoadmapView>> = {}, at = '/roadmap') =>
  render(<MemoryRouter initialEntries={[at]}><RoadmapView projects={[listed(), listed(VANS)]} {...props} /><Where /></MemoryRouter>)
const view = () => screen.getByRole('button', { name: /^View( · \d+)?$/ })
const place = () => screen.queryByTestId('view-panel')?.dataset.place ?? null
const inPanel = () => within(screen.getByTestId('view-panel'))
const button = (name: string | RegExp) => inPanel().getByRole('button', { name })
const ticks = () => inPanel().getAllByRole('checkbox').map(b => [b.getAttribute('aria-label'), (b as HTMLInputElement).checked])
const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
const lastAsked = () => ops.asked.filter(([q]) => q === 'getRoadmap').at(-1)![1]

const options = { statuses: [{ id: 'TODO:To do', name: 'To do', state: 'TODO' as const }, { id: 'DONE:Done', name: 'Done', state: 'DONE' as const }], agents: [{ id: 'a1', name: 'Kernel' }], products: [], from: null }

beforeEach(() => {
  ops.asked = []
  ops.errors = {}
  ops.data = {
    getRoadmap: answer(byDate([section(1, { cards: [card(4)] })]), { options }), getPins: [], getPanelList: { pinned: [], recent: [{ id: 'p2' }], nextCursor: null },
    getProjectSpaces: [{ id: 's1', key: 'shops', name: 'Shops', kind: 'TEAM', projectIds: ['p1', 'p2'] }],
  }
  localStorage.clear()
  windowIs(1440)
  frame = 1100
  resized = []
  vi.stubGlobal('ResizeObserver', class { constructor(private readonly told: () => void) {} observe() { resized.push(this.told) } disconnect() { resized = resized.filter(r => r !== this.told) } })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ width: frame, height: 0, top: 0, left: 0, right: frame, bottom: 0, x: 0, y: 0, toJSON: () => ({}) }))
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('the key @SC-2482', () => {
  it('is the panel’s last section, in Flow alone: what a dashed edge means', () => {
    for (const [mode, sections] of [['flow', ['Group by', 'Milestones from', 'Cards', 'Key']], ['cards', ['Group by', 'Milestones from', 'Cards']]] as const) {
      const { unmount } = show({}, `/roadmap?view=${mode}`)
      if (!place()) fireEvent.click(view())
      expect(inPanel().getAllByRole('region').map(r => r.getAttribute('aria-label'))).toEqual(sections)
      unmount()
    }
    show({}, '/roadmap?view=flow')
    const key = within(inPanel().getByRole('region', { name: 'Key' })).getByText('From another milestone')
    expect(key.firstElementChild!.className).toContain('border-dashed')
  })
})

describe('docked, undocked and closed @SC-2480', () => {
  it('is closed the first time, and then as it was left', () => {
    const first = show()
    expect(place()).toBeNull()
    fireEvent.click(view())
    expect([place(), screen.queryByRole('button', { name: 'View' })]).toEqual(['docked', null])
    first.unmount()
    const again = show()
    expect(place()).toBe('docked')
    fireEvent.click(button('Undock'))
    expect(place()).toBe('floating')
    fireEvent.click(button('Close'))
    again.unmount()
    show()
    expect(place()).toBeNull()
    fireEvent.click(view())
    expect(place()).toBe('floating')
    fireEvent.click(button('Dock'))
    expect(place()).toBe('docked')
  })
  it('takes the keyboard in as it opens, keeps it as it docks, and gives it back to View', () => {
    show()
    fireEvent.click(view())
    expect(document.activeElement).toBe(screen.getByTestId('view-panel'))
    const dock = button('Undock')
    dock.focus()
    fireEvent.click(dock)
    expect(document.activeElement).toBe(button('Dock'))
    fireEvent.click(button('Close'))
    expect(document.activeElement).toBe(view())
  })
  it('does not take it when it was only left open', () => {
    localStorage.setItem('roadmap-view-panel', 'open docked')
    show()
    expect([place(), document.activeElement]).toEqual(['docked', document.body])
  })
  it('Esc closes an open list first, then one that floats, and never a docked one', () => {
    show()
    fireEvent.click(view())
    fireEvent.click(button('Priority: Any'))
    escape()
    expect([button('Priority: Any').getAttribute('aria-expanded'), document.activeElement]).toEqual(['false', button('Priority: Any')])
    escape()
    expect(place()).toBe('docked')
    fireEvent.click(button('Undock'))
    fireEvent.click(button('Priority: Any'))
    escape()
    expect(place()).toBe('floating')
    escape()
    expect([place(), document.activeElement]).toEqual([null, view()])
  })
  it('leaves Esc to a box somewhere else on the page', () => {
    show({ chooser: <input aria-label="Elsewhere" /> })
    fireEvent.click(view())
    fireEvent.click(button('Priority: Any'))
    const other = screen.getByRole('textbox', { name: 'Elsewhere' })
    other.focus()
    escape()
    expect([button('Priority: Any').getAttribute('aria-expanded'), document.activeElement]).toEqual(['true', other])
    fireEvent.click(button('Undock'))
    other.focus()
    escape()
    expect(place()).toBe('floating')
  })
  it('a press outside closes one that floats, and nothing in it or docked does', () => {
    show()
    fireEvent.click(view())
    fireEvent.pointerDown(screen.getByText('Task 4'))
    expect(place()).toBe('docked')
    fireEvent.click(button('Undock'))
    fireEvent.pointerDown(button('Status: Any'))
    expect(place()).toBe('floating')
    fireEvent.pointerDown(screen.getByText('Task 4'))
    expect(place()).toBeNull()
  })
  it('floats where there is no room beside the roadmap, says why it can’t dock, and docks again when there is', () => {
    show()
    fireEvent.click(view())
    wide(860)
    expect(place()).toBe('floating')
    expect(button('Dock').getAttribute('aria-disabled')).toBe('true')
    wide(1100)
    expect(place()).toBe('docked')
    wide(860)
    fireEvent.pointerDown(screen.getByText('Task 4'))
    expect(place()).toBeNull()
    wide(1100)
    expect(place()).toBe('docked')
  })
  it('on a phone is a full sheet its button opens, with nothing to dock to', () => {
    localStorage.setItem('roadmap-view-panel', 'open docked')
    windowIs(390)
    show()
    expect(place()).toBeNull()
    fireEvent.click(view())
    expect(place()).toBe('sheet')
    expect(screen.getByRole('dialog', { name: 'View' })).toBeTruthy()
    expect(inPanel().queryByRole('button', { name: /ock$/ })).toBeNull()
    fireEvent.click(button('Close'))
    expect(place()).toBeNull()
  })
  it('keeps what is open on the roadmap and half typed in the panel as it moves', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Fold Milestone 1' }))
    fireEvent.click(view())
    fireEvent.change(inPanel().getByRole('searchbox'), { target: { value: 'va' } })
    for (const move of [() => fireEvent.click(button('Undock')), () => wide(800), () => wide(1100), () => fireEvent.click(button('Dock'))]) {
      move()
      expect((inPanel().getByRole('searchbox') as HTMLInputElement).value).toBe('va')
      expect(screen.getByRole('button', { name: 'Open Milestone 1' })).toBeTruthy()
    }
  })
})

describe('what is chosen @SC-2479 @SC-2471', () => {
  it('several values of each filter, in the address and in what is read, its list open while they are ticked', () => {
    show()
    fireEvent.click(view())
    fireEvent.click(button('Priority: Any'))
    for (const name of ['Medium', 'High']) fireEvent.click(inPanel().getByRole('checkbox', { name }))
    fireEvent.click(button('Needs attention: Any'))
    for (const name of ['At risk', 'Blocked']) fireEvent.click(inPanel().getByRole('checkbox', { name }))
    expect(inPanel().queryByRole('checkbox', { name: 'High' })).toBeNull()
    expect(where()).toBe('?priority=HIGH&priority=MEDIUM&needs=risk&needs=blocked')
    expect(lastAsked()).toEqual({ projectId: undefined, flow: false, groupBy: 'project', priorities: ['HIGH', 'MEDIUM'], attention: ['risk', 'blocked'] })
    expect(button('Priority: High, Medium')).toBeTruthy()
    fireEvent.click(button('Reset'))
    expect([where(), (button('Reset') as HTMLButtonElement).disabled]).toEqual(['', true])
  })
  it('while it isn’t docked a line says it, the button counts it, and Clear takes it off; docked, neither', () => {
    show({}, '/roadmap?from=space:shops&from=VANS&priority=HIGH&priority=MEDIUM')
    expect(screen.getByText(/^Shops and Delivery vans · High or Medium priority/)).toBeTruthy()
    expect(view().textContent).toBe('View · 2')
    fireEvent.click(view())
    expect(screen.queryByText(/High or Medium priority/)).toBeNull()
    fireEvent.click(button('Undock'))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect([where(), view().textContent]).toEqual(['', 'View'])
  })
  it('Milestones from: All projects with how many, its box offering spaces and recent ones, then finding by name', () => {
    show()
    fireEvent.click(view())
    expect(inPanel().getByText('All projects').textContent).toBe('All projects (2)')
    expect(ticks()).toEqual([['Tasks with no milestone', true], ['Operational work', true]])
    const box = inPanel().getByRole('searchbox', { name: 'Find a project or space' })
    fireEvent.click(box)
    expect(ticks()).toEqual([['Shops, 2 projects', false], ['Delivery vans, Shops', false], ["Projects you can't see", false], ['Tasks with no milestone', true], ['Operational work', true]])
    fireEvent.change(box, { target: { value: 'bak' } })
    fireEvent.click(inPanel().getByRole('checkbox', { name: 'Bakery, Shops' }))
    fireEvent.change(box, { target: { value: 'sho' } })
    fireEvent.click(inPanel().getByRole('checkbox', { name: 'Shops, 2 projects' }))
    expect(where()).toBe('?from=BAKE&from=space:shops')
    expect(within(inPanel().getByRole('list', { name: 'Chosen' })).getAllByRole('listitem').map(i => i.textContent)).toEqual(['Bakery', 'Shopsspace'])
    fireEvent.change(box, { target: { value: 'zzz' } })
    expect(inPanel().getByText('No project or space matches.')).toBeTruthy()
    fireEvent.click(button('Remove Bakery'))
    expect(where()).toBe('?from=space:shops')
    fireEvent.click(inPanel().getByRole('checkbox', { name: 'Tasks with no milestone' }))
    expect(lastAsked()).toMatchObject({ from: ['space:shops'], noMilestone: false })
  })
  it('says under the list that Recent could not be read, with Try again, while nothing is typed @SC-1929', () => {
    delete ops.data.getPanelList
    ops.errors.getPanelList = new TypeError('Failed to fetch')
    show()
    fireEvent.click(view())
    const box = inPanel().getByRole('searchbox', { name: 'Find a project or space' })
    fireEvent.click(box)
    expect(inPanel().getByText(/Recent could not be read/).textContent).toContain('Try again')
    expect(ticks().map(t => t[0])).toContain('Shops, 2 projects')
    fireEvent.change(box, { target: { value: 'bak' } })
    expect(inPanel().queryByText(/Recent could not be read/)).toBeNull()
  })
  it('a press on another filter opens it: the list above it closes once the press is over, and not under it', () => {
    show()
    fireEvent.click(view())
    const box = inPanel().getByRole('searchbox')
    box.focus()
    fireEvent.click(box)
    fireEvent.blur(box, { relatedTarget: button('Priority: Any') })
    expect(inPanel().getByRole('group', { name: 'Projects and spaces' })).toBeTruthy()
    fireEvent.click(button('Priority: Any'))
    expect([inPanel().queryByRole('group', { name: 'Projects and spaces' }), !!inPanel().getByRole('group', { name: 'Priority' })]).toEqual([null, true])
  })
  it('goes through a list by the arrow keys', () => {
    show()
    fireEvent.click(view())
    const box = inPanel().getByRole('searchbox')
    box.focus()
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(inPanel().getByRole('checkbox', { name: 'Shops, 2 projects' }))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(box)
  })
  it('in one project’s roadmap offers This project and those its tasks are with, and has no Group by', () => {
    ops.data.getRoadmap = answer([{ kind: 'own', sections: [section(1)], none: null }], { options: { ...options, from: [BAKERY, VANS] } })
    show({ only: 'p1', projects: [listed(), listed(VANS), listed({ id: 'p3', key: 'OTHER', name: 'Other' })] })
    fireEvent.click(view())
    expect(inPanel().queryByRole('tablist', { name: 'Group by' })).toBeNull()
    fireEvent.click(inPanel().getByRole('searchbox'))
    expect(ticks().map(t => t[0])).toEqual(['This project', 'Delivery vans', "Projects you can't see", 'Tasks with no milestone', 'Operational work'])
  })
  it('a long list has a box to find one, and an agent is offered only where there is one to ask of; never a type', () => {
    ops.data.getRoadmap = answer(byDate([section(1)]), { options: { ...options, statuses: Array.from({ length: 12 }, (_, n) => ({ id: `TODO:Step ${n}`, name: `Step ${n}`, state: 'TODO' as const })), agents: [] } })
    show()
    fireEvent.click(view())
    expect(inPanel().getAllByRole('button', { expanded: false }).map(b => b.getAttribute('aria-label'))).toEqual(['Status: Any', 'Priority: Any', 'Needs attention: Any'])
    fireEvent.click(button('Status: Any'))
    fireEvent.change(inPanel().getByRole('searchbox', { name: 'Find in Status' }), { target: { value: '11' } })
    expect(ticks().map(t => t[0])).toEqual(['Tasks with no milestone', 'Operational work', 'Step 11'])
  })
  it('Group by is one choice, and no filter', () => {
    show()
    fireEvent.click(view())
    fireEvent.click(inPanel().getByRole('tab', { name: 'Date' }))
    expect([where(), (button('Reset') as HTMLButtonElement).disabled]).toEqual(['?group=date', true])
  })
  it('that leaves nothing says so, with Clear filters', () => {
    ops.data.getRoadmap = answer(byDate([section(1, { hidden: 3 })]), { options })
    show({}, '/roadmap?priority=HIGH')
    expect(screen.getByText('Nothing matches the filters')).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Milestone 1' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(where()).toBe('')
    expect(screen.getByRole('region', { name: 'Milestone 1' })).toBeTruthy()
  })
})
