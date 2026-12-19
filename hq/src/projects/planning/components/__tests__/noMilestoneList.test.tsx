// @vitest-environment jsdom
/** The ungrouped tasks with no milestone, listed and given a parent (roadmap.md RD4a). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { NoMilestoneTasks } from '../../noMilestoneRead'
import { BAKERY, card, listed, VANS } from '../../__tests__/roadmapFixtures'

const OWN = { id: 'p9', key: 'MINE', name: 'Mine' }
const ops = vi.hoisted(() => ({ projects: [] as unknown[], plan: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useAction: (a: unknown) => a, useQuery: (q: string) => ({ data: q === 'getProjects' ? ops.projects : undefined, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn() }),
  getProjects: 'getProjects', findTasks: 'findTasks', updateTaskPlan: ops.plan,
}))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
vi.mock('../../../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))
vi.mock('../../../pages/NewTaskInMenu', () => ({ usePlacesFor: () => [] }))

import { NoMilestoneList } from '../item/NoMilestoneList'

const loose = (n: number, over = {}) => ({ ...card(n, { type: { name: 'Task', kind: 'TASK' }, ...over }), parent: null })
const onMore = vi.fn()
const show = (over: Partial<NoMilestoneTasks> = {}) => render(<MemoryRouter><NoMilestoneList onMore={onMore} tasks={{ ungrouped: [loose(1), loose(2)], left: 0, ungroupedTasks: { done: 1, total: 5, atRisk: 0 }, cards: [card(7, { title: 'New oven' })], ...over }} /></MemoryRouter>)
const boxes = () => screen.getAllByRole('checkbox').map(b => b.getAttribute('aria-label'))
const tick = (n: number) => fireEvent.click(screen.getByRole('checkbox', { name: `Select Task ${n}` }))

beforeEach(() => {
  ops.projects = [listed(), listed({ ...VANS, myRole: 'VIEWER' }), listed({ ...OWN, personalOwnerId: 'me', myRole: 'ADMIN' })]
  ops.plan.mockReset().mockResolvedValue({}); onMore.mockReset()
})
afterEach(cleanup)

it('says how many there are, as the card does, and lists them all, with more to ask for @SC-2601', () => {
  show({ ungrouped: Array.from({ length: 40 }, (_, n) => loose(n + 1)), left: 60 })
  expect(screen.getByText('5 in no epic or initiative, with no milestone · 1 done')).toBeTruthy()
  expect(screen.getAllByRole('listitem')).toHaveLength(40)
  fireEvent.click(screen.getByRole('button', { name: 'Show more, 60 left' }))
  expect(onMore).toHaveBeenCalledOnce()
})

it('gives the ticked ones a parent, the epics with no milestone offered first @SC-2601', async () => {
  show()
  tick(1); tick(2)
  fireEvent.click(screen.getByRole('button', { name: 'Set parent…' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Set the parent of 2 tasks' }))
  fireEvent.click(dialog.getByRole('radio', { name: /New oven/ }))
  await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Set parent' })) })
  expect(ops.plan.mock.calls.map(c => c[0])).toEqual([{ taskId: 't1', parentId: 't7' }, { taskId: 't2', parentId: 't7' }])
})

it('ticks only what the person plans, and never private tasks together with shared ones @SC-2601', () => {
  show({ ungrouped: [loose(1), loose(2, { project: VANS, mayPlan: false }), loose(3, { project: OWN })] })
  expect(boxes()).toEqual(['Select Task 1', 'Select Task 3'])
  tick(3)
  expect(boxes()).toEqual(['Select Task 3'])
  tick(3); tick(1)
  expect(boxes()).toEqual(['Select Task 1'])
})

it('says so where there are none', () => {
  show({ ungrouped: [], ungroupedTasks: { done: 0, total: 0, atRisk: 0 } })
  expect(screen.getByText('Every task here has a milestone, or is in an epic or initiative.')).toBeTruthy()
})
