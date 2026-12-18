/**
 * Words a task is moved to read (access.md A10): its parent's title, description and labels, and its milestone's name.
 * Moved by someone who can't see the work onto words someone who can't see it either wrote, the task is held as if its
 * own words had changed, in that writer's name, and an agent reading it is told so. A member's own move holds nothing.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Agent } from '@prisma/client'
import { prisma } from '../../test/db'
import { createProject, createTestTask, createUserWithRole, taskTypeOf } from '../../test/factories'
import { agentWithContent, orgModel, readyToDispatch } from './dispatchFixtures'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../storage/workspaceStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../storage/workspaceStore')>()
  return { ...actual, listWorkspacesByOwner: vi.fn().mockResolvedValue([]) }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../sites/activeRunTracker', () => ({ registerActiveRunTracker: vi.fn() }))
vi.mock('../../sites/channel/siteEventHandler', () => ({ onRunStatus: vi.fn() }))

import { updateTask } from '../../projects/actions'
import { updateTaskPlan } from '../../projects/planOperations'
import { addToMilestone, createMilestone } from '../../projects/planning/milestoneOperations'
import { addSubtasks } from '../../projects/planning/parentOperations'
import { connectionCaller } from '../../shared/testing/connectionCaller'
import { callOperation } from '../../server/controlplane/operations'
import { REWORDED_REASON } from '../taskExecutionReasons'
import { taskRunner } from '../TaskRunner'
import * as site from '../../test/fakes/siteRuntimeStore'

const as = (user: { id: string }) => ({ user, entities: { Task: prisma.task, Agent: prisma.agent, TaskComment: prisma.taskComment, Project: prisma.project } }) as never
type Person = { id: string }
let member: Person, planner: Person, agent: Agent, project: { id: string; key: string }
let number = 100

beforeEach(async () => {
  await readyToDispatch()
  await orgModel()
  member = await createUserWithRole('MEMBER', { displayName: 'Maya' })
  planner = await createUserWithRole('MEMBER', { displayName: 'Leader' })
  project = await createProject({ accessLevel: 'PRIVATE', key: 'FERN' })
  agent = await agentWithContent()
  await prisma.projectMember.createMany({ data: [
    { projectId: project.id, userId: member.id, role: 'MEMBER' }, { projectId: project.id, userId: planner.id, role: 'PLANNER' },
  ] })
  await prisma.projectAgent.create({ data: { projectId: project.id, agentId: agent.id } })
})

async function task(data: object = {}) {
  return createTestTask({ data: {
    title: 'Draft the page', description: 'As agreed', projectId: project.id, number: ++number, typeId: await taskTypeOf(project.id), state: 'TODO',
    onBehalfOfUserId: member.id, assignedAgentId: agent.id, rank: `r${number}`, ...data,
  } as never })
}
/** A milestone named on its page by this person, so its Activity says who named it. */
const namedBy = (who: Person, name = 'Launch') => createMilestone({ projectId: project.id, name }, as(who))
/** A task whose title this person wrote last, on its page. */
async function writtenBy(who: Person, title = 'Parent') {
  const t = await task()
  await updateTask({ taskId: t.id, title }, as(who))
  return t
}
const writer = async (id: string) => (await row(id)).rewordedById
const connection = (who: Person) => connectionCaller({ userId: who.id, role: 'MEMBER' })
const row = (id: string) => prisma.task.findUniqueOrThrow({ where: { id } })
const ran = () => site.dispatchedRuns.map(r => (r.payload.context as { task?: { taskId: string } }).task?.taskId)
const HELD = { runState: 'RUN_BLOCKED', runStateReason: REWORDED_REASON, executionState: 'NEEDS_YOU' }

/** Its turn in its agent's line: a start no member pressed Run for. */
async function itsTurn(id: string) {
  await prisma.task.update({ where: { id }, data: { runState: 'RUN_QUEUED', runStartedBy: 'person', runOnBehalfOfUserId: member.id, queuedByUserId: member.id } })
  await taskRunner.triggerNext(agent, project.id)
}

describe('words a task is moved to read @AS5 @SC-2397', () => {
  it('put by a Planner on a milestone a Planner named, it is held in the namer\'s name, with those beneath it that read it', async () => {
    const [launch, own] = [await namedBy(planner), await namedBy(member, 'Own')]
    const t = await task(), beneath = await task({ parentId: t.id }), apart = await task({ parentId: t.id, milestoneId: own.id })
    await updateTaskPlan({ taskId: t.id, milestoneId: launch.id }, as(planner))
    expect([await writer(t.id), await writer(beneath.id), await writer(apart.id)]).toEqual([planner.id, planner.id, null])
    await itsTurn(beneath.id)
    await vi.waitFor(async () => expect(await row(beneath.id)).toMatchObject(HELD))
    expect(ran()).toEqual([])
  })

  it('a milestone a member named, or a member\'s own move, holds nothing', async () => {
    const [members, planners] = [await namedBy(member, 'Members'), await namedBy(planner, 'Planners')]
    const [a, b] = [await task(), await task()]
    await updateTaskPlan({ taskId: a.id, milestoneId: members.id }, as(planner))
    await updateTaskPlan({ taskId: b.id, milestoneId: planners.id }, as(member))
    await addToMilestone({ milestoneId: planners.id, taskIds: [a.id] }, as(member))
    expect([await writer(a.id), await writer(b.id)]).toEqual([null, null])
  })

  it('by every way onto a milestone: several at once on its page, and update_task', async () => {
    const launch = await namedBy(planner)
    const [a, b] = [await task(), await task()]
    await addToMilestone({ milestoneId: launch.id, taskIds: [a.id] }, as(planner))
    await callOperation('update_task', connection(planner), { taskId: b.id, milestoneId: launch.id })
    expect([await writer(a.id), await writer(b.id)]).toEqual([planner.id, planner.id])
  })

  it('put by a Planner under a task whose words a Planner wrote, by every way, it is held; under a member\'s, nothing', async () => {
    const [theirs, members] = [await writtenBy(planner, 'Do it my way'), await writtenBy(member, 'As agreed')]
    const [a, b, c, d] = [await task(), await task(), await task(), await task()]
    await updateTaskPlan({ taskId: a.id, parentId: theirs.id }, as(planner))
    await addSubtasks({ taskId: theirs.id, subtaskIds: [b.id] }, as(planner))
    await callOperation('change_tasks', connection(planner), { taskIds: [c.id], parent: theirs.id })
    await callOperation('update_task', connection(planner), { taskId: d.id, parent: members.id })
    expect(await Promise.all([a, b, c, d].map(t => writer(t.id)))).toEqual([planner.id, planner.id, planner.id, null])
  })

  it('under a Planner\'s words by a member\'s own move, nothing is held', async () => {
    const theirs = await writtenBy(planner, 'Do it my way')
    const [a, b] = [await task(), await task()]
    await updateTaskPlan({ taskId: a.id, parentId: theirs.id }, as(member))
    await addSubtasks({ taskId: theirs.id, subtaskIds: [b.id] }, as(member))
    expect([await writer(a.id), await writer(b.id)]).toEqual([null, null])
  })

  it('an agent reading it is told they are that person\'s words', async () => {
    const theirs = await writtenBy(planner, 'Do it my way'), t = await task()
    await addSubtasks({ taskId: theirs.id, subtaskIds: [t.id] }, as(planner))
    const details = await callOperation('get_task_details', connection(member), { taskId: t.id }) as { unreadWords?: { changedBy: string; note: string } }
    expect(details.unreadWords).toMatchObject({ changedBy: 'Leader', note: expect.stringContaining("its parent's") })
  })
})
