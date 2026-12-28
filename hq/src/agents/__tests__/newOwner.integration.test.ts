/**
 * A new owner's access is never used by a start nobody made themselves until they have read the task (Home and Questions spec, O7;
 * adr-0248). Each way a run starts, against who chose the owner. The page's operations, the tools, the scheduler, the
 * runner and the dispatch are real; only the site is a fake.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Agent } from '@prisma/client'
import type { CapabilityClaims } from '@agenthix/core'
import { prisma } from '../../test/db'
import { createProject, createTestTask, createUserWithRole, joinProjectAs, taskTypeOf } from '../../test/factories'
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
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../sites/activeRunTracker', () => ({ registerActiveRunTracker: vi.fn() }))
vi.mock('../../sites/channel/siteEventHandler', () => ({ onRunStatus: vi.fn() }))

import { startSchedulesDue } from '../../automation/scheduledStart'
import { runTask } from '../../projects/actions'
import { setTaskOnBehalfOf } from '../../projects/onBehalfOfOperations'
import { handOverOpenTasks } from '../../projects/openTaskHandover'
import { startAgent } from '../../projects/agentStart'
import { readAsOwner } from '../../projects/owner/changeOwner'
import { getTaskByKey } from '../../projects/queries'
import { reviewTaskWords } from '../../projects/taskWords'
import { callOperation } from '../../server/controlplane/operations'
import type { CallerContext } from '../../server/controlplane/types'
import { dispatchTaskRun } from '../dispatchService'
import { NEW_OWNER_REASON, TaskOwnerUnreadError } from '../taskExecutionReasons'
import { taskRunner } from '../TaskRunner'
import * as site from '../../test/fakes/siteRuntimeStore'

const as = (id: string) => ({ user: { id }, entities: { Task: prisma.task, Agent: prisma.agent, Project: prisma.project } }) as never
let first: string, next: string, other: string, agent: Agent, project: { id: string; key: string }
let number = 100

beforeEach(async () => {
  await readyToDispatch()
  await orgModel()
  ;[first, next, other] = (await Promise.all(['First', 'Next', 'Other'].map(displayName => createUserWithRole('MEMBER', { displayName })))).map(u => u!.id) as [string, string, string]
  project = await createProject({ accessLevel: 'PRIVATE', key: 'FERN' })
  agent = await agentWithContent()
  for (const id of [first, next, other]) await joinProjectAs(project.id, id, 'MEMBER')
  await prisma.projectAgent.create({ data: { projectId: project.id, agentId: agent.id } })
})

const task = async (data: object = {}) => createTestTask({ data: {
  title: 'Draft the page', projectId: project.id, number: ++number, typeId: await taskTypeOf(project.id), state: 'TODO', onBehalfOfUserId: first, assignedAgentId: agent.id, rank: `r${number}`, ...data,
} as never })
const row = (id: string) => prisma.task.findUniqueOrThrow({ where: { id } })
const owner = (taskId: string, to: string, by: string) => setTaskOnBehalfOf({ taskId, userId: to }, as(by))
const HELD = { runState: 'RUN_BLOCKED', runStateReason: NEW_OWNER_REASON, executionState: 'NEEDS_YOU' }
/** Whose access each dispatched run was given. */
const ranAs = () => site.dispatchedRuns.map(r => (r.payload as { onBehalfOfUserId?: string }).onBehalfOfUserId)

const anAgentsRun = (): CallerContext => ({ kind: 'run', claims: {
  tokenType: 'capability', userId: other, runner: { kind: 'project', projectId: project.id }, startedBy: 'person', onBehalfOfUserId: other, agentId: agent.id,
  sessionId: 'a-session', projectId: project.id, workspaceId: null, taskId: null, role: 'MEMBER', siteId: 'site-1',
  permissions: { bypassed: false, allowedTools: [], allowedBashPatterns: [], neverTools: [] },
} as unknown as CapabilityClaims })
const due = () => ({ scheduleAt: new Date(Date.now() - 1000), scheduleNextDueAt: new Date(Date.now() - 1000) })
const queued = (startedBy: string, person: string | null) => ({ runState: 'RUN_QUEUED' as const, executionState: 'WAITING' as const, runStartedBy: startedBy, runOnBehalfOfUserId: person, queuedByUserId: person })

/** What was asked for before the owner changed, how it comes to start after, and whose access it has: null for the owner's. */
const STARTS: Array<[string, () => object, (id: string) => Promise<unknown>, () => string | null]> = [
  ['a Run somebody pressed', () => queued('person', other), () => taskRunner.triggerNext(agent, project.id), () => other],
  ['a Run whose presser has left', () => queued('person', null), () => taskRunner.triggerNext(agent, project.id), () => null],
  ['a start time somebody set', () => ({ ...due(), scheduleSetByUserId: other }), () => startSchedulesDue(new Date()), () => other],
  ['a start time nobody is known to have set', () => due(), () => startSchedulesDue(new Date()), () => null],
  ["an agent's start, in line", () => queued('agent', null), () => taskRunner.triggerNext(agent, project.id), () => null],
  ["an agent's start, after", () => ({}), id => callOperation('run_task', anAgentsRun(), { taskId: id }), () => null],
  ['its site coming back', () => ({ ...queued('agent', null), runStateReason: 'site unreachable — held for reconnect' }), id => taskRunner.runTask(id, agent, 'agent', null), () => null],
]

describe('a start after the owner changed @SC-2661', () => {
  it.each(STARTS)('%s: held for an owner somebody else chose, unless it is somebody’s own', async (_name, asked, start, starter) => {
    const t = await task(asked())
    await owner(t.id, next, first)
    await start(t.id)
    if (starter()) {
      await vi.waitFor(() => expect(ranAs()).toEqual([starter()]))
      return
    }
    await vi.waitFor(async () => expect(await row(t.id)).toMatchObject(HELD))
    expect(ranAs()).toEqual([])
    // Only its owner lets it go on, and it goes on as theirs.
    await expect(readAsOwner({ taskId: t.id }, as(first))).rejects.toMatchObject({ statusCode: 409 })
    expect(await row(t.id)).toMatchObject(HELD)
    await readAsOwner({ taskId: t.id }, as(next))
    await vi.waitFor(() => expect(ranAs()).toEqual([next]))
  })

  it.each(STARTS)('%s: goes ahead for an owner who took it themselves', async (_name, asked, start, starter) => {
    const t = await task(asked())
    await owner(t.id, next, next)
    await start(t.id)
    await vi.waitFor(() => expect(ranAs()).toEqual([starter() ?? next]))
  })
})

describe('a task whose new owner has not read it @SC-2661', () => {
  it("isn't let go by another member's Review of its words, and is by anyone's Run, as theirs", async () => {
    const t = await task({ ...queued('agent', null), rewordedAt: new Date(), rewordedById: other })
    await owner(t.id, next, first)
    await taskRunner.triggerNext(agent, project.id)
    await vi.waitFor(async () => expect((await row(t.id)).runState).toBe('RUN_BLOCKED'))
    await reviewTaskWords({ taskId: t.id, rewordedAt: (await row(t.id)).rewordedAt!.toISOString() }, as(first))
    await vi.waitFor(async () => expect(await row(t.id)).toMatchObject(HELD))
    await runTask({ taskId: t.id }, as(first))
    await vi.waitFor(() => expect(ranAs()).toEqual([first]))
    expect((await row(t.id)).ownerUnread).toBe(true)
  })

  it('is read by its owner pressing Run', async () => {
    const t = await task()
    await owner(t.id, next, first)
    await runTask({ taskId: t.id }, as(next))
    expect((await row(t.id)).ownerUnread).toBe(false)
  })

  it('says so on its page, and tells its owner once a start waits', async () => {
    const t = await task(queued('agent', null))
    await owner(t.id, next, first)
    expect(await getTaskByKey({ taskKey: `FERN-${t.number}` }, as(next))).toMatchObject({ newOwner: { you: true } })
    expect(await getTaskByKey({ taskKey: `FERN-${t.number}` }, as(first))).toMatchObject({ newOwner: { you: false, name: 'Next' } })
    await taskRunner.triggerNext(agent, project.id)
    await vi.waitFor(async () => expect((await prisma.notification.findMany({ where: { type: 'task_waiting' } })).map(n => n.userId)).toEqual([next]))
  })

  it('is held as it is dispatched too, where its owner changed after the claim', async () => {
    const t = await task({ ...queued('agent', null), runState: 'RUN_ACTIVE', executionState: 'RUNNING', ownerUnread: true })
    await expect(dispatchTaskRun(t.id, agent, 'agent')).rejects.toBeInstanceOf(TaskOwnerUnreadError)
    expect(ranAs()).toEqual([])
  })

  it('keeps a run under way with whoever owned it as it started', async () => {
    const t = await task({ ...queued('agent', null), runState: 'RUN_ACTIVE', executionState: 'RUNNING', runId: 'r1' })
    await owner(t.id, next, first)
    expect(await row(t.id)).toMatchObject({ onBehalfOfUserId: next, runOnBehalfOfUserId: first, runState: 'RUN_ACTIVE' })
  })

  it('its line goes on past it', async () => {
    const held = await task(queued('agent', null))
    const after = await task(queued('agent', null))
    await owner(held.id, next, first)
    await taskRunner.triggerNext(agent, project.id)
    await vi.waitFor(async () => expect((await row(after.id)).runState).toBe('RUN_ACTIVE'))
    expect(await row(held.id)).toMatchObject(HELD)
  })
})

it('tasks given on as somebody leaves are unread by whoever gets them, and a start of theirs waits for the task’s own owner', async () => {
  const theirs = await task(queued('agent', null))
  const started = await task({ onBehalfOfUserId: next, ...queued('person', first) })
  const byAnother = await task(queued('person', next))
  await handOverOpenTasks({ projectId: project.id, fromUserId: first, destination: { kind: 'person', userId: other }, actorId: next })
  expect(await row(byAnother.id)).toMatchObject({ onBehalfOfUserId: other, runOnBehalfOfUserId: next })
  expect(await row(theirs.id)).toMatchObject({ onBehalfOfUserId: other, ownerUnread: true })
  expect(await row(started.id)).toMatchObject({ onBehalfOfUserId: next, ownerUnread: true, runOnBehalfOfUserId: null })
  expect(await prisma.taskActivity.findMany({ where: { kind: 'OWNER_CHANGED' } })).toMatchObject([{ taskId: theirs.id, userId: next }, { taskId: byAnother.id, userId: next }])
})

it('a task whose owner can’t work here says in its activity who took it up, whichever press did', async () => {
  const planner = (await createUserWithRole('MEMBER', { displayName: 'Pat' }))!.id
  await joinProjectAs(project.id, planner, 'PLANNER')
  const [run, start] = [await task({ onBehalfOfUserId: planner }), await task({ onBehalfOfUserId: planner })]
  await runTask({ taskId: run.id }, as(next))
  await startAgent(project.id, agent.id, [start.id], next)
  for (const t of [run, start]) {
    expect((await row(t.id)).onBehalfOfUserId).toBe(next)
    expect(await prisma.taskActivity.findMany({ where: { taskId: t.id, kind: 'OWNER_CHANGED' } })).toMatchObject([{ userId: next, detail: { fromUserId: planner, toUserId: next } }])
  }
})
