/**
 * A task run paused at the end of a step, for a change to its site or a move of its project's files, as its end arrives
 * from the site: the task waits for that, in words, with its conversation marked so the run after carries on where it
 * stopped. When nothing holds it any more, it starts again at once; while something does, it is never lost.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { FILES_MOVING, runPausedReason } from '@agenthix/core'
import { prisma } from '../../test/db'
import { createSession } from '../../test/factories'
import { addTask, agentInProject, frame, startsLanded, stateOf } from './taskRunFixtures'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../sites/activeRunTracker', () => ({ registerActiveRunTracker: vi.fn() }))
const listeners = vi.hoisted(() => new Map<string, (e: unknown, siteId: string) => Promise<void>>())
vi.mock('../../sites/channel/siteEventHandler', () => ({
  onRunStatus: (name: string, l: (e: unknown, siteId: string) => Promise<void>) => listeners.set(name, l),
}))

// First: the runner registers with the listener as it loads.
import { TaskRunner } from '../TaskRunner'
import { settledRunState } from '../taskStatusListener'
import { HELD_FOR_MOVE_REASON } from '../taskExecutionReasons'
import { ProjectFilesUnreachedError } from '../../sites/siteUnreachable'
import * as dispatchFake from '../../test/fakes/dispatchService'

let seq = 0
const changes: string[] = []

async function pausedRunOnSite(withHold: boolean) {
  const site = await prisma.executionSite.create({ data: { siteId: `paused-site-${++seq}-${Date.now()}`, label: 'office-server', protocolVersion: '1.0' } })
  if (withHold) {
    const row = await prisma.scheduledChange.create({ data: {
      source: `site:${site.siteId}`, changeId: `c-${seq}`, siteId: site.siteId, kind: 'upgrade', at: new Date(Date.now() + 2 * 60_000),
      state: 'pausing', lastUpdate: 'pausing', machineName: 'office-server', sentAt: new Date(), pausedAt: new Date(), expectedMinutes: 20,
    } })
    changes.push(row.id)
  }
  const where = await agentInProject()
  const task = await addTask(where, { runState: 'RUN_ACTIVE', runId: 'run-p', runStartedBy: 'person' })
  dispatchFake.placeTask(task.id, site.siteId)
  const session = await createSession({ agentId: where.agent.id, taskId: task.id, sessionType: 'task', metadata: { agentId: where.agent.id } })
  const paused = frame(task.id, 'run-p', { status: 'CANCELLED', error: runPausedReason('the upgrade of office-server') })
  return { site, task, session, paused }
}

const marked = async (sessionId: string) =>
  ((await prisma.agentSession.findUniqueOrThrow({ where: { id: sessionId } })).metadata as Record<string, unknown>).pausedForScheduledChange === true

afterEach(async () => {
  await prisma.scheduledChange.deleteMany({ where: { id: { in: changes.splice(0) } } })
})

describe('a task run that paused for a change to its site @SC-2679', () => {
  it("reads as waiting, with the run's own reason, not finished, stopped or blocked", () => {
    const e = frame('t', 'r', { status: 'CANCELLED', error: runPausedReason('the resize of lab') })
    expect(settledRunState(e)).toEqual({ runState: 'RUN_QUEUED', reason: 'Paused for the resize of lab. It carries on by itself.' })
    expect(settledRunState(frame('t', 'r', { status: 'CANCELLED', error: 'Stopped by the resize of lab' })).runState).toBe('RUN_NONE')
  })

  it('waits for the change holding its site, saying so, with its conversation marked to carry on', async () => {
    const { site, task, session, paused } = await pausedRunOnSite(true)
    await listeners.get('task-machine')!(paused, site.siteId)
    await startsLanded([task.id])

    const state = await stateOf(task.id)
    expect(state.runState).toBe('RUN_QUEUED')
    expect(state.runStateReason).toBe('Paused for the upgrade of office-server. It carries on by itself when that is done.')
    expect(await marked(session.id)).toBe(true)
    expect(dispatchFake.dispatchedTaskRuns).toEqual([])
  })

  it('starts again at once when no change holds its site any more', async () => {
    const { site, task, session, paused } = await pausedRunOnSite(false)
    await listeners.get('task-machine')!(paused, site.siteId)
    await startsLanded([task.id])

    expect(await stateOf(task.id)).toMatchObject({ runState: 'RUN_ACTIVE' })
    expect(dispatchFake.dispatchedTaskRuns.map(r => r.taskId)).toEqual([task.id])
    expect(await marked(session.id)).toBe(true)
  })
})

describe("a task run that paused for the move of its project's files", () => {
  const PAUSED = runPausedReason('the move of its files to another machine')

  async function pausedForMove() {
    const { site, task, session } = await pausedRunOnSite(false)
    await prisma.project.update({ where: { id: task.projectId }, data: { executionSiteId: site.id } })
    const report = (projectLocks: object[]) => prisma.executionSite.update({ where: { id: site.id }, data: { status: 'ONLINE', health: {
      takenAt: new Date().toISOString(), runs: { running: 0, maxAtOnce: 4 }, disk: null, docker: { running: true, version: null },
      agentImage: { name: 'agent', present: true, version: null }, ceilings: null, memoryNearlyFull: false, projectLocks,
    } } })
    return { site, task, session, report, lock: { project: task.projectId, why: 'move', from: 'office-1', to: 'office-2', since: new Date().toISOString() } }
  }
  const ends = (taskId: string, siteId: string) =>
    listeners.get('task-machine')!(frame(taskId, 'run-p', { status: 'CANCELLED', error: PAUSED }), siteId)

  it('waits while the lock lasts, asking nothing of the site, and starts by itself when it ends', async () => {
    const { site, task, session, report, lock } = await pausedForMove()
    await report([lock])
    await ends(task.id, site.siteId)
    await startsLanded([task.id])
    expect(await stateOf(task.id)).toMatchObject({ runState: 'RUN_QUEUED', runStateReason: HELD_FOR_MOVE_REASON, runStartedBy: 'person' })

    const runner = new TaskRunner()
    expect(await runner.hasHeldTasks(site.siteId)).toBe(false)
    await runner.drainHeldTasks(site.siteId)
    await startsLanded([task.id])
    expect(dispatchFake.dispatchTaskRun).not.toHaveBeenCalled()

    await report([])
    expect(await runner.hasHeldTasks(site.siteId)).toBe(true)
    await runner.drainHeldTasks(site.siteId)
    await vi.waitFor(async () => expect(await stateOf(task.id)).toMatchObject({ runState: 'RUN_ACTIVE', runId: expect.any(String), runStartedBy: 'person' }))
    expect(dispatchFake.dispatchedTaskRuns.map(r => r.taskId)).toEqual([task.id])
    expect(await marked(session.id)).toBe(true)
  })

  it('is asked again after the site refused it, before hq had heard of the lock', async () => {
    const { site, task, report } = await pausedForMove()
    await report([])
    dispatchFake.dispatchTaskRun.mockRejectedValueOnce(new ProjectFilesUnreachedError(FILES_MOVING, site.siteId))
    await ends(task.id, site.siteId)
    await vi.waitFor(async () => expect(await stateOf(task.id)).toMatchObject({ runState: 'RUN_QUEUED', runStateReason: HELD_FOR_MOVE_REASON }))

    await new TaskRunner().drainHeldTasks(site.siteId)
    await vi.waitFor(async () => expect(await stateOf(task.id)).toMatchObject({ runState: 'RUN_ACTIVE', runId: expect.any(String) }))
  })
})
