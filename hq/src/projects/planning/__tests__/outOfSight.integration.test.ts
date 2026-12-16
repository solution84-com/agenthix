/**
 * What is said of a task in a project the reader can't see (access.md A14, A16): its number, whether it is done, and who
 * put it there. Never its status, who it is for, or which agent did it; and what isn't there answers as it does.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import { prisma } from '../../../test/db'
import { createAgent } from '../../../test/factories'
import { chatCtx, chatSession } from '../../../server/controlplane/__tests__/controlPlaneFixtures'
import { listMilestonesOp } from '../../../server/controlplane/planOps'
import { getRoadmapOp } from '../../../server/controlplane/roadmapOp'
import { getTaskDetailsOp } from '../../../server/controlplane/taskOps'
import { updateTaskOp } from '../../../server/controlplane/taskWriteOps'
import type { CallerContext } from '../../../server/controlplane/types'
import { ctx } from '../../__tests__/projectsHarness'
import { updateTaskPlan } from '../../planOperations'
import { getTaskActivity } from '../../taskActivityQueries'
import { getBoardView } from '../../boardViewOperations'
import { getAllTasks, getProject, getProjectByKey, getTask, getTaskByKey, getTasks } from '../../queries'
import { getTaskList } from '../../taskList/taskListQuery'
import { getTaskBlockers } from '../blockerOperations'
import { findTasks } from '../findTasks'
import { milestoneAddress } from '../milestoneAddress'
import { getMilestoneElsewhere } from '../milestoneElsewhere'
import { getMilestoneActivity } from '../milestoneActivityRead'
import { takeOffMilestone } from '../milestoneOperations'
import { getMilestoneByKey, getMilestoneOutOfSight, getMilestones } from '../milestoneReads'
import { getProjectOverview } from '../overviewRead'
import { takeOffSubtask } from '../parentOperations'
import { getReleasedMilestones, getRoadmap } from '../roadmapRead'
import { getSubtasks, getSubtasksOutOfSight } from '../subtasks'
import { getTimelineRows } from '../timelineRows'
import { planWorld, refusal } from './planWorld'

const connection = (userId: string, projectIds: string[] | null = null) =>
  ({ kind: 'connection', connection: { connectionId: 'c', userId, role: 'MEMBER', groups: new Set(), projectIds } }) as unknown as CallerContext

/** An agent of Olive's, who sees every project, plans with the tools; Bram sees the bakery alone. */
async function withAgent() {
  const w = await planWorld()
  const agent = await createAgent({ name: 'Oven Keeper' })
  await chatSession(w.owner.id, agent.id)
  const day = await w.milestone(w.bakery.id, 'Opening day')
  const open = await w.task(w.bakery.id, 'Open the shop'), bread = await w.task(w.bakery.id, 'Choose the bread')
  // For Una, who has done nothing.
  const oven = await w.task(w.ovens.id, 'Secret oven', { onBehalfOfUserId: w.outsider.id })
  const asAgent = (taskId: string, change: object) => updateTaskOp(chatCtx(w.owner.id, 'MEMBER', { agentId: agent.id }), { taskId, ...change })
  return { ...w, agent, day, open, bread, oven, asAgent, parent: `BAKE-${open.number}` }
}

describe("a subtask's status @SC-2415", () => {
  it('is counted only where the reader sees the subtask: to anyone else it is open, or done', async () => {
    const w = await planWorld()
    const open = await w.task(w.bakery.id, 'Open the shop')
    await w.task(w.bakery.id, 'Choose the bread', { parentId: open.id, state: 'IN_PROGRESS' })
    const oven = await w.task(w.ovens.id, 'Secret oven', { parentId: open.id, state: 'BACKLOG' })
    const said = async (who: { id: string }) => {
      const { progress } = await getSubtasks({ taskId: open.id }, ctx(who))
      const row = (await getTaskList({ projectId: w.bakery.id }, ctx(who))).rows.find(r => r.id === open.id)!
      expect(row.progress).toEqual(progress)
      return progress
    }
    const before = await said(w.baker)
    expect(before).toEqual({ done: 0, total: 2, backlog: 0, todo: 0, inProgress: 1 })
    expect(await said(w.owner)).toEqual({ done: 0, total: 2, backlog: 1, todo: 0, inProgress: 1 })
    await prisma.task.update({ where: { id: oven.id }, data: { state: 'IN_PROGRESS' } })
    expect(await said(w.baker)).toEqual(before)
    await prisma.task.update({ where: { id: oven.id }, data: { state: 'DONE' } })
    expect(await said(w.baker)).toEqual({ ...before, done: 1 })
  })
})

describe('an agent that planned @SC-2416', () => {
  it("is named in a task's Activity only to who sees what it moved; to anyone else it is an agent, with no id", async () => {
    const w = await withAgent()
    await w.asAgent(w.oven.id, { parent: w.parent })
    await w.asAgent(w.oven.id, { parent: null })
    const read = (who: { id: string }, taskId = w.open.id) => getTaskActivity({ taskId }, ctx(who))
    for (const r of await read(w.baker)) expect(r).toMatchObject({ kind: 'EDITED', by: 'agent', name: 'An agent', agentId: null, detail: { fields: ['subtasks'] } })
    expect(await read(w.baker)).toHaveLength(2)
    expect(JSON.stringify(await read(w.baker))).not.toMatch(new RegExp(`Oven Keeper|${w.agent.id}|${w.oven.id}`))
    for (const r of await read(w.owner)) expect(r).toMatchObject({ name: 'Oven Keeper', agentId: w.agent.id, detail: { fields: ['subtasks'] } })
    // What it did to a task they see names it, and no row says which tasks it was about.
    await w.asAgent(w.bread.id, { parent: w.parent })
    expect((await read(w.baker))[0]).toMatchObject({ name: 'Oven Keeper', agentId: w.agent.id })
    expect((await read(w.baker, w.bread.id))[0]).toMatchObject({ name: 'Oven Keeper', detail: { fields: ['parentId'] } })
    expect(JSON.stringify([await read(w.baker), await read(w.owner)])).not.toContain(w.bread.id)
    // Nor is it named by a line kept from before lines said what they were about.
    await prisma.taskActivity.updateMany({ where: { taskId: w.open.id }, data: { detail: { fields: ['subtasks'] } } })
    expect(JSON.stringify(await read(w.baker))).not.toMatch(new RegExp(`Oven Keeper|${w.agent.id}`))
  })

  it('is "An agent" among who added what is out of sight, never who the task is for; Remove takes what agents added as one', async () => {
    const w = await withAgent()
    const brick = await w.task(w.ovens.id, 'Secret brick', { onBehalfOfUserId: w.outsider.id })
    const van = await w.task(w.vans.id, 'Secret van')
    for (const id of [w.oven.id, brick.id]) await w.asAgent(id, { parent: w.parent, milestoneId: `BAKE-${w.day.number}` })
    await updateTaskPlan({ taskId: van.id, parentId: w.open.id, milestoneId: w.day.id }, ctx(w.owner))
    const agents = { addedBy: 'agent', userId: null, name: 'An agent', count: 2, removable: true }
    const olive = { addedBy: w.owner.id, userId: w.owner.id, name: 'Olive', count: 1, removable: true }
    const [beneath, onDay] = [await getSubtasksOutOfSight({ taskId: w.open.id }, ctx(w.baker)), await getMilestoneOutOfSight({ milestoneId: w.day.id }, ctx(w.baker))]
    for (const said of [beneath, onDay]) {
      expect(said).toEqual({ mayRemove: true, addedBy: [agents, olive] })
      expect(JSON.stringify(said)).not.toMatch(new RegExp(`Una|${w.outsider.id}|Oven Keeper|${w.agent.id}`))
    }
    expect(await takeOffSubtask({ taskId: w.open.id, addedBy: 'agent' }, ctx(w.baker))).toEqual({ taken: 2 })
    expect(await takeOffMilestone({ milestoneId: w.day.id, addedBy: 'agent' }, ctx(w.baker))).toEqual({ taken: 2 })
    expect(await prisma.task.findMany({ where: { parentId: w.open.id, milestoneId: w.day.id }, select: { id: true } })).toEqual([{ id: van.id }])
  })
})

it("every read of a plan says nothing of where what it joins is, and asked for by name it isn't there @AS7 @AS8 @SC-2415", async () => {
  const w = await planWorld()
  const mine = await w.milestone(w.bakery.id, 'Opening day')
  const theirs = await w.milestone(w.ovens.id, 'Their day', { description: 'Classified' })
  const gone = await w.milestone(w.vans.id, 'Gone day', { releasedAt: new Date('2031-07-08T09:10:11Z'), releasedById: w.owner.id })
  const top = await w.epic(w.bakery.id, 'Opening', { milestoneId: mine.id })
  const mid = await w.epic(w.ovens.id, 'Middle', { parentId: top.id, planFinish: new Date('2028-01-01') })
  const low = await w.task(w.bakery.id, 'Low', { parentId: mid.id })
  const leaf = await w.task(w.vans.id, 'Classified leaf', { parentId: low.id, planFinish: new Date('2029-01-01') })
  const under = await w.epic(w.ovens.id, 'Pointed at', { milestoneId: theirs.id })
  const inherits = await w.epic(w.bakery.id, 'Inherits', { parentId: under.id })
  const past = await w.epic(w.bakery.id, 'Was released', { milestoneId: gone.id })
  const blocker = await w.task(w.vans.id, 'Classified blocker'), far = await w.epic(w.vans.id, 'Far top')
  const loose = await w.epic(w.bakery.id, 'Loose', { parentId: far.id })
  await prisma.taskBlock.createMany({ data: [top, low, inherits, loose].map(t => ({ taskId: t.id, blockedById: blocker.id })) })
  await updateTaskPlan({ taskId: mid.id, milestoneId: mine.id }, ctx(w.owner))
  const me = ctx(w.baker), limited = connection(w.owner.id, [w.bakery.id])
  const reads: Record<string, () => unknown> = {
    subtasks: () => getSubtasks({ taskId: top.id }, me), lower: () => getSubtasks({ taskId: low.id }, me), inherits: () => getSubtasks({ taskId: inherits.id }, me),
    addedBy: () => getSubtasksOutOfSight({ taskId: top.id }, me), blockers: () => getTaskBlockers({ taskId: top.id }, me),
    findParent: () => findTasks({ as: 'parent', text: 'Class' }, me), findByKey: () => findTasks({ as: 'parent', text: 'OVEN-' }, me), findAny: () => findTasks({ as: 'parent' }, me),
    findSubtask: () => findTasks({ as: 'subtask', taskId: top.id }, me), findBlocker: () => findTasks({ as: 'blocker', taskId: top.id }, me),
    task: () => getTask({ taskId: past.id }, me), byKey: () => getTaskByKey({ taskKey: `BAKE-${past.number}` }, me), tasks: () => getTasks({ projectId: w.bakery.id }, me), all: () => getAllTasks({}, me),
    project: () => getProject({ projectId: w.bakery.id }, me), projectByKey: () => getProjectByKey({ key: 'BAKE' }, me), list: () => getTaskList({ projectId: w.bakery.id }, me),
    board: () => getBoardView({ projectId: w.bakery.id, kind: 'STATE' }, me), due: () => getSubtasks({ taskId: past.id }, me),
    get_task_details: () => getTaskDetailsOp(connection(w.baker.id), { taskId: past.id }),
    roadmap: () => getRoadmap({ flow: true }, me), one: () => getRoadmap({ projectId: w.bakery.id, flow: true }, me), released: () => getReleasedMilestones({ flow: true }, me),
    byDate: () => getRoadmap({ groupBy: 'date', flow: true }, me), blocked: () => getRoadmap({ attention: ['blocked'], flow: true }, me), unseen: () => getRoadmap({ from: ['unseen', 'none', 'OVEN'] }, me),
    dates: () => getRoadmap({ dates: true }, me), datesByDate: () => getRoadmap({ dates: true, groupBy: 'date' }, me), datesOfOne: () => getRoadmap({ dates: true, projectId: w.bakery.id }, me), datesReleased: () => getReleasedMilestones({ dates: true }, me),
    under: () => getTimelineRows({ taskId: top.id }, me), underLow: () => getTimelineRows({ taskId: low.id }, me), underMine: () => getTimelineRows({ milestone: mine.id }, me),
    underTheirs: () => getTimelineRows({ milestone: milestoneAddress(theirs.id) }, me), underNone: () => getTimelineRows({ none: true }, me),
    overview: () => getProjectOverview({ projectId: w.bakery.id }, me), milestones: () => getMilestones({ projectId: w.bakery.id }, me),
    page: () => getMilestoneByKey({ milestoneKey: `BAKE-${mine.number}` }, me), activity: () => getMilestoneActivity({ milestoneId: mine.id }, me), addedHere: () => getMilestoneOutOfSight({ milestoneId: mine.id }, me),
    elsewhere: () => getMilestoneElsewhere({ address: milestoneAddress(theirs.id) }, me), elsewhereReleased: () => getMilestoneElsewhere({ address: milestoneAddress(gone.id) }, me),
    get_roadmap: () => getRoadmapOp(connection(w.baker.id), {}), list_milestones: () => listMilestonesOp(connection(w.baker.id), { projectId: w.bakery.id }),
    limited: () => getRoadmapOp(limited, {}), limitedToOne: () => getRoadmapOp(limited, { projectId: w.bakery.id }), limitedList: () => listMilestonesOp(limited, { projectId: w.bakery.id }),
  }
  const secrets = ['2031-07', w.ovens.id, w.vans.id, 'OVEN', 'VAN-', 'Ovens', 'Vans', '2029-01-01', 'Classified', mid.id, leaf.id, under.id, blocker.id, theirs.id, gone.id, far.id]
  for (const [name, read] of Object.entries(reads)) {
    const said = JSON.stringify(await read())
    for (const secret of secrets) expect(said, name).not.toContain(secret)
    // A parent's date may be told as a parent's, and never as a day of what is under a row. Whole dates are looked for:
    // a year alone turns up in a random id or address.
    if (/^(dates|under)/.test(name)) expect(said, name).not.toContain('2028-01-01')
  }
  for (const [hidden, none] of [
    [() => getMilestoneByKey({ milestoneKey: `OVEN-${theirs.number}` }, me), () => getMilestoneByKey({ milestoneKey: 'OVEN-999' }, me)],
    [() => getMilestoneActivity({ milestoneId: theirs.id }, me), () => getMilestoneActivity({ milestoneId: 'none' }, me)],
    [() => getMilestoneOutOfSight({ milestoneId: theirs.id }, me), () => getMilestoneOutOfSight({ milestoneId: 'none' }, me)],
    [() => updateTaskPlan({ taskId: low.id, milestoneId: theirs.id }, me), () => updateTaskPlan({ taskId: low.id, milestoneId: 'none' }, me)],
    [() => getRoadmap({ projectId: w.ovens.id }, me), () => getRoadmap({ projectId: 'none' }, me)],
    [() => getSubtasks({ taskId: mid.id }, me), () => getSubtasks({ taskId: 'none' }, me)],
    [() => getTimelineRows({ taskId: mid.id }, me), () => getTimelineRows({ taskId: 'none' }, me)],
    [() => getTimelineRows({ milestone: theirs.id }, me), () => getTimelineRows({ milestone: 'none' }, me)],
    [() => getTimelineRows({ milestone: milestoneAddress(far.id) }, me), () => getTimelineRows({ milestone: 'none' }, me)],
    [() => getTimelineRows({ none: true, projectId: w.ovens.id }, me), () => getTimelineRows({ none: true, projectId: 'none' }, me)],
    [() => getTaskBlockers({ taskId: mid.id }, me), () => getTaskBlockers({ taskId: 'none' }, me)],
    [() => findTasks({ as: 'subtask', taskId: mid.id }, me), () => findTasks({ as: 'subtask', taskId: 'none' }, me)],
    [() => getMilestoneElsewhere({ address: milestoneAddress(far.id) }, me), () => getMilestoneElsewhere({ address: milestoneAddress('none') }, me)],
  ] as const) {
    const said = await refusal(hidden())
    expect(said?.[0]).toBe(404)
    expect(said).toEqual(await refusal(none()))
  }
})
