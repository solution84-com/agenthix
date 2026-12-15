/**
 * A task runs on words a member has seen (access.md A10; AS5, AS12). The page's own operations, a connection's and an
 * agent's tools, the scheduler, the runner and the dispatch are real; only the site is a fake.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Agent } from '@prisma/client'
import type { CapabilityClaims } from '@agenthix/core'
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

import { startSchedulesDue } from '../../automation/scheduledStart'
import { setTaskSchedule } from '../../automation/operations'
import { createTask, runTask, updateTask } from '../../projects/actions'
import { moveTask } from '../../projects/taskTypeOperations'
import { getTaskByKey } from '../../projects/queries'
import { getTaskOnBehalfOf, setTaskOnBehalfOf } from '../../projects/onBehalfOfOperations'
import { setProjectMemberRole } from '../../projects/memberActions'
import { reviewTaskWords } from '../../projects/taskWords'
import { startAgent } from '../../projects/agentStart'
import { queueAsPerson } from '../../conversations/work/tasks/startRun'
import { connectionCaller } from '../../shared/testing/connectionCaller'
import { callOperation } from '../../server/controlplane/operations'
import type { CallerContext } from '../../server/controlplane/types'
import { notifyApprovalWaiting } from '../approvalNotification'
import { dispatchTaskRun } from '../dispatchService'
import { LOST_ACCESS_REASON, REWORDED_REASON, TaskRewordedError } from '../taskExecutionReasons'
import { taskRunner } from '../TaskRunner'
import * as site from '../../test/fakes/siteRuntimeStore'

const as = (user: { id: string }) => ({ user, entities: { Task: prisma.task, Agent: prisma.agent, TaskComment: prisma.taskComment, Project: prisma.project } }) as never
type Person = { id: string }
let member: Person, other: Person, planner: Person, agent: Agent, project: { id: string; key: string }
let number = 100

beforeEach(async () => {
  await readyToDispatch()
  await orgModel()
  ;[member, other] = [await createUserWithRole('MEMBER', { displayName: 'Maya' }), await createUserWithRole('MEMBER', { displayName: 'Omar' })]
  planner = await createUserWithRole('MEMBER', { displayName: 'Leader' })
  project = await createProject({ accessLevel: 'PRIVATE', key: 'FERN' })
  agent = await agentWithContent()
  await prisma.projectMember.createMany({ data: [
    { projectId: project.id, userId: member.id, role: 'MEMBER' }, { projectId: project.id, userId: other.id, role: 'MEMBER' },
    { projectId: project.id, userId: planner.id, role: 'PLANNER' },
  ] })
  await prisma.projectAgent.create({ data: { projectId: project.id, agentId: agent.id } })
})

async function task(data: object = {}) {
  return createTestTask({ data: {
    title: 'Draft the page', description: 'As agreed', projectId: project.id, number: ++number, typeId: await taskTypeOf(project.id), state: 'TODO',
    onBehalfOfUserId: member.id, assignedAgentId: agent.id, rank: `r${number}`, ...data,
  } as never })
}
const row = (id: string) => prisma.task.findUniqueOrThrow({ where: { id } })
const rewrite = (id: string, who = planner) => updateTask({ taskId: id, description: 'Something else entirely' }, as(who))
const ran = () => site.dispatchedRuns.map(r => (r.payload.context as { task?: { taskId: string } }).task?.taskId)
const HELD = { runState: 'RUN_BLOCKED', runStateReason: REWORDED_REASON, executionState: 'NEEDS_YOU' }

/** A run of another task that Maya started, whose agent calls the tools. */
function agentInMayasRun(claims: Partial<CapabilityClaims> = {}): CallerContext {
  return { kind: 'run', claims: {
    tokenType: 'capability', userId: member.id, runner: { kind: 'project', projectId: project.id }, startedBy: 'person', onBehalfOfUserId: member.id, agentId: agent.id,
    sessionId: 'a-session', projectId: project.id, workspaceId: null, taskId: null, role: 'MEMBER', siteId: 'site-1',
    permissions: { bypassed: false, allowedTools: [], allowedBashPatterns: [], neverTools: [] }, ...claims,
  } }
}

/** Each way a run starts that no member pressed Run for. */
const STARTS: Array<[string, (id: string) => Promise<unknown>]> = [
  ['its start time', async id => {
    await prisma.task.update({ where: { id }, data: { scheduleAt: new Date(Date.now() - 1000), scheduleNextDueAt: new Date(Date.now() - 1000), scheduleSetByUserId: member.id } })
    return startSchedulesDue(new Date())
  }],
  ["its turn in its agent's line", async id => {
    await prisma.task.update({ where: { id }, data: { runState: 'RUN_QUEUED', runStartedBy: 'person', runOnBehalfOfUserId: member.id, queuedByUserId: member.id } })
    return taskRunner.triggerNext(agent, project.id)
  }],
  ["another agent's start", id => callOperation('run_task', agentInMayasRun(), { taskId: id })],
  ['its site coming back', async id => {
    await prisma.task.update({ where: { id }, data: { runState: 'RUN_QUEUED', runStartedBy: 'person', runOnBehalfOfUserId: member.id, runStateReason: 'site unreachable — held for reconnect' } })
    return taskRunner.runTask(id, agent, 'person', member.id)
  }],
]

describe('a task someone who can\'t see the work reworded waits for a member to read it @AS5 @SC-2397', () => {
  it.each(STARTS)('%s holds it', async (_name, start) => {
    const t = await task()
    await rewrite(t.id)
    expect(await row(t.id)).toMatchObject({ rewordedById: planner.id })
    await start(t.id)
    await vi.waitFor(async () => expect(await row(t.id)).toMatchObject(HELD))
    expect(ran()).toEqual([])
  })

  it.each(STARTS)('%s runs it as ever when a member changed the words', async (_name, start) => {
    const t = await task()
    await rewrite(t.id, other)
    await start(t.id)
    await vi.waitFor(() => expect(ran()).toEqual([t.id]))
  })

  it('the words say who, to the members, and to nobody else', async () => {
    const t = await task()
    await rewrite(t.id)
    await STARTS[1]![1](t.id)
    const taskKey = `FERN-${t.number}`
    expect(await getTaskByKey({ taskKey }, as(other))).toMatchObject({ runState: 'RUN_BLOCKED', runStateReason: 'Waiting for you: Leader changed what it says', reworded: { byName: 'Leader' } })
    const theirs = await getTaskByKey({ taskKey }, as(planner))
    expect(theirs).toMatchObject({ runState: null, executionState: null, runStateReason: null })
    expect(theirs).not.toHaveProperty('reworded')
    // The stored notification names nobody (adr-0100).
    const told = await prisma.notification.findMany({ where: { type: 'task_waiting' } })
    expect(told.map(n => n.userId)).toEqual([member.id])
    expect(told[0]!.body).not.toContain('Leader')
  })

  it('its line goes on past it', async () => {
    const held = await task({ runState: 'RUN_QUEUED', runStartedBy: 'person', runOnBehalfOfUserId: member.id })
    const next = await task({ runState: 'RUN_QUEUED', runStartedBy: 'person', runOnBehalfOfUserId: member.id })
    await rewrite(held.id)
    await taskRunner.triggerNext(agent, project.id)
    await vi.waitFor(() => expect(ran()).toEqual([next.id]))
    expect(await row(held.id)).toMatchObject(HELD)
  })

  it('words changed after the claim are caught where they are read', async () => {
    const t = await task({ runState: 'RUN_ACTIVE', runStartedBy: 'schedule' })
    await rewrite(t.id)
    await expect(dispatchTaskRun(t.id, agent, 'schedule')).rejects.toBeInstanceOf(TaskRewordedError)
    expect(ran()).toEqual([])
  })

  it('a moved card, a priority or a date releases nothing, whoever changes them, and an agent of a member\'s has read nothing for them', async () => {
    const t = await task()
    await rewrite(t.id)
    for (const who of [planner, member]) {
      await moveTask({ taskId: t.id, state: 'IN_PROGRESS' }, as(who))
      await moveTask({ taskId: t.id, state: 'TODO' }, as(who))
      await updateTask({ taskId: t.id, priority: 'HIGH' }, as(who))
      // The same words again are no edit.
      await updateTask({ taskId: t.id, description: 'Something else entirely' }, as(who))
    }
    await callOperation('update_task', agentInMayasRun(), { taskId: t.id, description: 'An agent tidied it' })
    expect(await row(t.id)).toMatchObject({ rewordedById: planner.id })
    await STARTS[2]![1](t.id)
    expect(await row(t.id)).toMatchObject(HELD)
  })
})

describe('what lets it go on @AS5 @SC-2398', () => {
  async function held() {
    const t = await task({ runState: 'RUN_QUEUED', runStartedBy: 'schedule' })
    await rewrite(t.id)
    await taskRunner.triggerNext(agent, project.id)
    expect(await row(t.id)).toMatchObject(HELD)
    return t
  }
  const read = { rewordedById: null, rewordedAt: null }

  it("a member's Review, as it was started", async () => {
    const t = await held()
    await reviewTaskWords({ taskId: t.id, rewordedAt: (await row(t.id)).rewordedAt!.toISOString() }, as(other))
    await vi.waitFor(() => expect(ran()).toEqual([t.id]))
    expect(await row(t.id)).toMatchObject({ ...read, runStartedBy: 'schedule' })
    // Pressed again, there is nothing left to read.
    expect(await prisma.notification.count({ where: { type: 'task_waiting', status: 'unread' } })).toBe(0)
  })

  it('a member running it', async () => {
    const t = await held()
    await runTask({ taskId: t.id }, as(other))
    await vi.waitFor(() => expect(ran()).toEqual([t.id]))
    expect(await row(t.id)).toMatchObject({ ...read, runStartedBy: 'person', runOnBehalfOfUserId: other.id })
  })

  it('a member editing the words, from a page that showed them the change', async () => {
    const t = await held()
    await updateTask({ taskId: t.id, title: 'Draft the page, properly', rewordedAt: (await row(t.id)).rewordedAt!.toISOString() } as never, as(other))
    await vi.waitFor(() => expect(ran()).toEqual([t.id]))
    expect(await row(t.id)).toMatchObject(read)
  })

  it("not an edit from a page opened before the change, nor one that names none: it is saved, and the start stays held", async () => {
    const t = await held()
    const seen = (await row(t.id)).rewordedAt!.toISOString()
    await updateTask({ taskId: t.id, title: 'From an old page' }, as(other))
    expect(await row(t.id)).toMatchObject({ ...HELD, title: 'From an old page', rewordedById: planner.id })
    await updateTask({ taskId: t.id, description: 'Changed again' }, as(planner))
    await updateTask({ taskId: t.id, title: 'From a page a change behind', rewordedAt: seen } as never, as(other))
    expect(await row(t.id)).toMatchObject({ ...HELD, title: 'From a page a change behind', description: 'Changed again', rewordedById: planner.id })
    expect(ran()).toEqual([])
  })

  it("a member's own connection says what it read the same way, as get_task_details gives it, and a Planner is told nothing of it", async () => {
    const t = await held()
    const mine = connectionCaller({ userId: other.id, role: 'MEMBER' })
    const details = await callOperation('get_task_details', mine, { taskId: t.id }) as { unreadWords: { changedBy: string; rewordedAt: string; note: string } }
    expect(details.unreadWords).toMatchObject({ changedBy: 'Leader', note: expect.stringContaining('no Member or Admin has read it since') })
    expect(await callOperation('get_task_details', connectionCaller({ userId: planner.id, role: 'MEMBER' }), { taskId: t.id })).not.toHaveProperty('unreadWords')
    await callOperation('update_task', mine, { taskId: t.id, description: 'Without reading' })
    expect(await row(t.id)).toMatchObject(HELD)
    await callOperation('update_task', mine, { taskId: t.id, description: 'Having read it', rewordedAt: details.unreadWords.rewordedAt })
    await vi.waitFor(() => expect(ran()).toEqual([t.id]))
    expect(await callOperation('get_task_details', mine, { taskId: t.id })).not.toHaveProperty('unreadWords')
  })

  it('a member setting its time, and a later rewording holds that one again', async () => {
    const t = await task()
    await rewrite(t.id)
    await setTaskSchedule({ taskId: t.id, at: new Date(Date.now() + 3_600_000).toISOString() }, as(member))
    expect(await row(t.id)).toMatchObject(read)
    await updateTask({ taskId: t.id, title: 'Changed at 16:00' }, as(planner))
    await startSchedulesDue(new Date(Date.now() + 3_700_000))
    expect(await row(t.id)).toMatchObject(HELD)
  })

  it('a member giving the held start a time: it waits for that time, and starts then', async () => {
    const t = await held()
    await setTaskSchedule({ taskId: t.id, at: new Date(Date.now() + 3_600_000).toISOString() }, as(member))
    expect(await row(t.id)).toMatchObject({ ...read, runState: 'RUN_NONE' })
    await startSchedulesDue(new Date(Date.now() + 3_700_000))
    await vi.waitFor(() => expect(ran()).toEqual([t.id]))
  })

  it('a held start is taken away as a waiting one is: by a member moving the task to Done, never by a Planner', async () => {
    const t = await held()
    await expect(moveTask({ taskId: t.id, state: 'DONE' }, as(planner))).rejects.toMatchObject({ statusCode: 403 })
    expect(await row(t.id)).toMatchObject(HELD)
    await moveTask({ taskId: t.id, state: 'DONE' }, as(member))
    expect(await row(t.id)).toMatchObject({ runState: 'RUN_NONE', rewordedById: planner.id })
    await reviewTaskWords({ taskId: t.id, rewordedAt: (await row(t.id)).rewordedAt!.toISOString() }, as(member))
    expect(await row(t.id)).toMatchObject({ runState: 'RUN_NONE', rewordedById: null })
    expect(ran()).toEqual([])
  })

  it('not the Review of words changed since, nor anyone\'s who does not work there', async () => {
    const t = await held()
    const seen = (await row(t.id)).rewordedAt!.toISOString()
    await updateTask({ taskId: t.id, title: 'And again' }, as(planner))
    await expect(reviewTaskWords({ taskId: t.id, rewordedAt: seen }, as(member))).rejects.toMatchObject({ statusCode: 409 })
    await expect(reviewTaskWords({ taskId: t.id, rewordedAt: seen }, as(planner))).rejects.toMatchObject({ statusCode: 403 })
    expect(await row(t.id)).toMatchObject(HELD)
  })
})

describe("a Planner's task becomes the member's who takes it up @AS12 @SC-2399", () => {
  const MADE: Array<[string, () => Promise<string>]> = [
    ['the page', async () => ((await createTask({ projectId: project.id, title: 'From a plan', description: 'Do it' }, as(planner))) as { id: string }).id],
    ['their connection', async () => ((await callOperation('create_task', connectionCaller({ userId: planner.id, role: 'MEMBER' }), { projectId: 'FERN', title: 'From a plan', description: 'Do it' })) as { taskId: string }).taskId],
  ]

  it.each(MADE)('made by %s: a Member gives it an agent and presses Run, and it runs for that Member, whom it asks', async (_name, make) => {
    const id = await make()
    expect(await row(id)).toMatchObject({ onBehalfOfUserId: planner.id, rewordedById: planner.id })
    expect((await getTaskOnBehalfOf({ taskId: id }, as(member)))!.onBehalfOf).toMatchObject({ userId: planner.id, hasAccess: true })
    await updateTask({ taskId: id, assignedAgentId: agent.id }, as(member))
    expect(await row(id)).toMatchObject({ onBehalfOfUserId: member.id })
    await runTask({ taskId: id }, as(member))
    await vi.waitFor(() => expect(ran()).toEqual([id]))
    expect(await row(id)).toMatchObject({ runState: 'RUN_ACTIVE', onBehalfOfUserId: member.id })
    expect(site.dispatchedRuns[0]!.payload.onBehalfOfUserId).toBe(member.id)
    await notifyApprovalWaiting(id, agent.id, 'It wants to run npm test')
    expect((await prisma.notification.findMany({ where: { type: 'tool_approval' } })).map(n => n.userId)).toEqual([member.id])
  })

  it('whoever only gave it an agent has not read it: nothing but a Run, a time, a Review or an edit starts it', async () => {
    const id = await MADE[0]![1]()
    await updateTask({ taskId: id, assignedAgentId: agent.id }, as(member))
    await callOperation('run_task', agentInMayasRun(), { taskId: id })
    expect(await row(id)).toMatchObject(HELD)
  })

  it('by scheduling it, by running it for someone demoted since, and by an agent working for a member', async () => {
    const scheduled = await MADE[0]![1]()
    await setTaskSchedule({ taskId: scheduled, at: new Date(Date.now() + 3_600_000).toISOString() }, as(member))
    expect(await row(scheduled)).toMatchObject({ onBehalfOfUserId: member.id, rewordedAt: null })

    const left = await task({ onBehalfOfUserId: planner.id })
    await runTask({ taskId: left.id }, as(other))
    await vi.waitFor(() => expect(ran()).toEqual([left.id]))
    expect(await row(left.id)).toMatchObject({ onBehalfOfUserId: other.id })

    const byAgent = await MADE[0]![1]()
    await callOperation('change_tasks', agentInMayasRun(), { taskIds: [byAgent], assignedAgentId: agent.id })
    expect(await row(byAgent)).toMatchObject({ onBehalfOfUserId: member.id, rewordedById: planner.id })
  })

  it("by starting its agent in the Workroom, or asking for its run in a conversation: theirs, and held unless the words were read", async () => {
    // A task of someone who is a Planner now, whose words nobody changed, and one a Planner reworded.
    const [plain, unread] = [await task({ onBehalfOfUserId: planner.id }), await task({ onBehalfOfUserId: planner.id })]
    await rewrite(unread.id)
    expect(await startAgent(project.id, agent.id, [plain.id, unread.id], other.id)).toEqual({ started: 2, agents: 1 })
    await vi.waitFor(() => expect(ran()).toEqual([plain.id]))
    expect(await row(plain.id)).toMatchObject({ onBehalfOfUserId: other.id, runOnBehalfOfUserId: other.id, runState: 'RUN_ACTIVE' })
    expect(await row(unread.id)).toMatchObject({ onBehalfOfUserId: other.id, rewordedById: planner.id })

    const asked = await task({ onBehalfOfUserId: planner.id })
    await rewrite(asked.id)
    const conversation = await prisma.conversation.create({ data: {
      home: 'PROJECT', projectId: project.id, openedById: member.id, agentId: agent.id, members: { create: { personId: member.id, role: 'ADMIN', addedById: member.id } },
    } as never })
    const queued = await queueAsPerson({
      conversationId: conversation.id, turnId: 'a-turn', agentId: agent.id, home: 'PROJECT', projectId: project.id, taskId: null, actingUserId: member.id, readerUserId: null, trigger: 'MESSAGE', role: 'MEMBER',
    } as never, asked.id, 'run_task')
    expect(queued).toMatchObject({ id: asked.id })
    await prisma.task.updateMany({ where: { runState: 'RUN_ACTIVE' }, data: { runState: 'RUN_NONE' } })
    expect(await taskRunner.runTask(asked.id, agent, 'person', member.id)).toMatchObject({ outcome: 'failed', reason: expect.stringContaining('a member has to read it first') })
    expect(await row(asked.id)).toMatchObject({ ...HELD, onBehalfOfUserId: member.id })
  })

  it('a task for someone who works there stays theirs, and one blocked for lost access is not released by taking it up', async () => {
    const theirs = await task({ assignedAgentId: null })
    await updateTask({ taskId: theirs.id, assignedAgentId: agent.id }, as(other))
    expect(await row(theirs.id)).toMatchObject({ onBehalfOfUserId: member.id })
    const lost = await task({ assignedAgentId: null, onBehalfOfUserId: planner.id, runState: 'RUN_BLOCKED', runStateReason: 'the person this task is done on behalf of can no longer work in its project — a project admin must choose someone else' })
    await updateTask({ taskId: lost.id, assignedAgentId: agent.id }, as(other))
    expect(await row(lost.id)).toMatchObject({ onBehalfOfUserId: planner.id, runState: 'RUN_BLOCKED' })
  })
})

describe('someone who lost the work: nothing is done for them, whichever of their tasks was held (adr-0089, adr-0102)', () => {
  const demote = () => setProjectMemberRole({ projectId: project.id, userId: member.id, role: 'PLANNER' }, as(other))
  beforeEach(async () => { await prisma.projectMember.update({ where: { projectId_userId: { projectId: project.id, userId: other.id } }, data: { role: 'ADMIN' } }) })

  it.each(STARTS.filter(([name]) => name !== "another agent's start"))('a task with no agent is left as it was; given one behind hq\'s back, %s still starts nothing for them', async (_name, start) => {
    const t = await task({ assignedAgentId: null })
    await demote()
    expect(await row(t.id)).toMatchObject({ runState: 'RUN_NONE', runStateReason: null, onBehalfOfUserId: member.id })
    await prisma.task.update({ where: { id: t.id }, data: { assignedAgentId: agent.id } })
    await start(t.id)
    await vi.waitFor(async () => expect(await row(t.id)).toMatchObject({ runState: 'RUN_BLOCKED', runStateReason: LOST_ACCESS_REASON }))
    expect(ran()).toEqual([])
  })

  it('that task becomes the member\'s who gives it an agent, and runs for them', async () => {
    const t = await task({ assignedAgentId: null })
    await demote()
    await updateTask({ taskId: t.id, assignedAgentId: agent.id }, as(other))
    expect(await row(t.id)).toMatchObject({ onBehalfOfUserId: other.id })
    await runTask({ taskId: t.id }, as(other))
    await vi.waitFor(() => expect(site.dispatchedRuns.map(r => r.payload.onBehalfOfUserId)).toEqual([other.id]))
  })

  it('one with an agent is held, and starts for nobody until an admin says who it is for', async () => {
    const t = await task()
    await demote()
    expect(await row(t.id)).toMatchObject({ runState: 'RUN_BLOCKED', runStateReason: LOST_ACCESS_REASON })
    await expect(runTask({ taskId: t.id }, as(other))).rejects.toMatchObject({ statusCode: 409 })
    await setProjectMemberRole({ projectId: project.id, userId: member.id, role: 'MEMBER' }, as(other))
    await expect(runTask({ taskId: t.id }, as(member))).rejects.toMatchObject({ statusCode: 409 })
    await setTaskOnBehalfOf({ taskId: t.id, userId: member.id }, as(other))
    await runTask({ taskId: t.id }, as(member))
    await vi.waitFor(() => expect(ran()).toEqual([t.id]))
  })
})
