// @vitest-environment jsdom
/**
 * Someone's own private tasks and what others read (access.md A15; roadmap.md RD7a, RD10b): neither is offered for a milestone of the other, so who plans
 * nowhere else has no way to add to it, and a milestone in their own space takes them. Over the real list of places.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
const h = vi.hoisted(() => ({ data: {} as Record<string, unknown> }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))
vi.mock('wasp/client/operations', () => {
  const ops = ['getProjects', 'getMyPersonalProject', 'getRoadmap', 'getProjectSpaces', 'getReleasedMilestones', 'getTaskTypes', 'getMilestoneChoices', 'getMilestoneActivity', 'getMilestoneOutOfSight', 'getSubtasksOutOfSight', 'findTasks', 'getProjectSprints', 'getCustomFields', 'getTask', 'getTaskWorkspaces', 'getRoleToAsk']
  const actions = ['createTask', 'updateTaskPlan', 'createMilestone', 'updateMilestone', 'releaseMilestone', 'reopenMilestone', 'deleteMilestone', 'takeOffMilestone', 'takeOffSubtask', 'addSubtasks', 'addToMilestone', 'setTaskSchedule', 'addTasksToSprint', 'setTaskFieldValue']
  return {
    ...Object.fromEntries(ops.map(o => [o, o])), ...Object.fromEntries(actions.map(a => [a, vi.fn()])), useAction: (a: unknown) => a,
    useQuery: (q: string, args: unknown) => ({ data: typeof h.data[q] === 'function' ? (h.data[q] as (args: unknown) => unknown)(args) : h.data[q], error: null, dataUpdatedAt: Date.now(), refetch: vi.fn() }),
  }
})
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: null, isConnected: false }) }))
vi.mock('../../../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))
vi.mock('../../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))
// The whole form as it is opened: the projects it offers are `NewTaskDetails`' (NewTaskForm.test.tsx).
vi.mock('../../../newTask/NewTaskIn', () => ({ NewTaskIn: () => null }))

import { answer, BAKERY, byDate, card, listed, section, VANS, without } from '../../__tests__/roadmapFixtures'
import type { ListedProject } from '../../roadmapProjects'
import { inRoadmapOrder } from '../../roadmapProjects'
import { MilestonePage } from '../item/MilestonePage'
import { RoadmapView } from '../roadmap/RoadmapView'

const SPACE = { id: 'own', key: 'ME', name: 'me' }
const space = listed({ ...SPACE, personalSpace: true, personalOwnerId: 'u1', myRole: null })
const viewed = listed({ myRole: 'VIEWER' }), vans = listed(VANS)
const has = (...projects: ListedProject[]) => { h.data.getProjects = projects }
const roadmap = (only?: string) => render(<MemoryRouter><RoadmapView only={only} projects={inRoadmapOrder(h.data.getProjects as ListedProject[])} /></MemoryRouter>)
const page = (project = BAKERY) => render(<MemoryRouter><MilestonePage refreshMs={1000} onDeleted={vi.fn()} milestone={{
  id: 'm1', key: `${project.key}-101`, number: 101, name: 'Opening day', description: null, date: null, releasedAt: null, createdAt: new Date(), project, releasedBy: null,
  total: { done: 0, total: 0, atRisk: 0 }, unseen: 0, mayPlan: false, closed: false, tasks: { cards: [], ungrouped: [] }, ungroupedTasks: { done: 0, total: 0, atRisk: 0 },
}} /></MemoryRouter>)
const box = () => screen.queryByRole('textbox', { name: 'Add a task' })
const offered = () => { fireEvent.focus(box()!); fireEvent.click(screen.getByRole('button', { name: /^Project: / })); return screen.getAllByRole('menuitemradio').map(o => o.querySelector('.truncate')!.textContent) }
const plus = () => screen.queryByRole('button', { name: 'Add to Milestone 1' })

beforeEach(() => { h.data = { getMyPersonalProject: SPACE, getMilestoneActivity: { rows: [], more: false }, getTaskTypes: [] } })
afterEach(cleanup)

describe('a Viewer who plans only in their own space @SC-2469 @SC-2470', () => {
  beforeEach(() => { has(space, viewed); h.data.getRoadmap = answer(byDate([section(1)], without([card(4)]))) })
  it('has no box on a milestone others read, and no + on it; what has no milestone takes their own', () => {
    page()
    expect(box()).toBeNull()
    cleanup()
    roadmap()
    expect(plus()).toBeNull()
    expect(screen.getByRole('button', { name: 'Add an epic with no milestone' })).toBeTruthy()
  })
  it('has both on a milestone in their own space', () => {
    page(SPACE)
    expect(offered()).toEqual(['Your space'])
    cleanup()
    h.data.getRoadmap = answer(byDate([section(1, { milestone: { project: SPACE } })]))
    roadmap()
    expect(plus()).toBeTruthy()
  })
  it('is asked by + New for the milestones of what they make there, which hq says are their own', () => {
    h.data.getMilestoneChoices = (asked: { projectId: string }) => [asked.projectId === 'own' ? { id: 'm2', key: 'ME-1', name: 'My day', date: null, project: SPACE } : { id: 'm1', key: 'BAKE-101', name: 'Opening day', date: null, project: BAKERY }]
    roadmap()
    fireEvent.click(screen.getByRole('button', { name: 'New' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Epic' }))
    const dialog = within(screen.getByRole('dialog', { name: 'New epic' }))
    fireEvent.click(dialog.getByRole('button', { name: /Milestone/ }))
    expect(screen.getByText('My day')).toBeTruthy()
    expect(screen.queryByText('Opening day')).toBeNull()
  })
})

describe('someone who plans elsewhere too @SC-2469 @SC-2470', () => {
  it('is offered those projects for a milestone others read, and not their own space', () => {
    has(space, viewed, vans)
    page()
    expect(screen.getByRole('textbox', { name: 'Add a task' })).toBeTruthy()
    expect(offered()).toEqual(['Delivery vans'])
  })
  it('is offered their own space by + New until such a milestone is chosen', () => {
    has(space, viewed, vans)
    h.data.getRoadmap = answer(byDate([section(1)]))
    h.data.getMilestoneChoices = [{ id: 'm1', key: 'BAKE-101', name: 'Opening day', date: null, project: BAKERY }]
    roadmap()
    expect(plus()).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Epic' }))
    const projects = () => within(screen.getByLabelText('Project')).getAllByRole('option').map(o => o.textContent)
    expect(projects()).toEqual(['Your space', 'Delivery vans'])
    fireEvent.click(within(screen.getByRole('dialog', { name: 'New epic' })).getByRole('button', { name: /Milestone/ }))
    fireEvent.click(screen.getByText('Opening day'))
    expect(projects()).toEqual(['Delivery vans'])
  })
  it('has no + on it from their own space’s roadmap, where only their own tasks show', () => {
    has(space, viewed, vans)
    h.data.getRoadmap = answer([{ kind: 'others', sections: [section(1)], none: null }])
    roadmap('own')
    expect(plus()).toBeNull()
  })
  it('is offered their own space alone for a milestone in it', () => {
    has(space, viewed, vans)
    page(SPACE)
    expect(offered()).toEqual(['Your space'])
  })
})
