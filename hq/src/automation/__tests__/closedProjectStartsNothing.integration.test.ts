/**
 * Nothing starts in a closed project (spaces spec S18; SR6), against the real test database: the scheduler leaves
 * its due start times and its routines alone, and run dispatch refuses it, said as a closed project and never as a
 * person's lost access. The project is closed by its column here, not by Close, so the test does not lean on Close
 * having cleared anything first.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createProject, createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
const dispatched = vi.hoisted(() => ({ routines: [] as string[] }))
vi.mock('../routineDispatch', () => ({
  dispatchRoutineRun: vi.fn(async (s: { routine: { id: string } }) => {
    dispatched.routines.push(s.routine.id)
    return { runId: 'run-1', sessionId: 'session-1', siteId: 'site-1' }
  }),
}))
vi.mock('../../notifications/persistent', () => ({
  raisePersistentNotification: vi.fn(async () => undefined), clearPersistentNotification: vi.fn(async () => undefined),
}))

import { startSchedulesDue } from '../scheduledStart'
import { fireRoutinesDue } from '../routineFiring'
import { dispatchTaskRun } from '../../agents/dispatchService'
import * as taskRunnerFake from '../../test/fakes/TaskRunner'
import * as siteStore from '../../test/fakes/siteRuntimeStore'
import { makeTask } from '../../projects/__tests__/projectsHarness'

const NOW = new Date('2026-12-03T09:00:20Z')
const DUE = new Date('2026-12-03T09:00:00Z')

/** A closed project with a member, its task due to start and its routine due to fire, both on the member's behalf. */
async function closedWithWorkDue() {
  const member = await createUserWithRole('MEMBER')
  const project = await createProject({ closedAt: new Date('2026-12-01T10:00:00Z') })
  await prisma.projectMember.create({ data: { projectId: project.id, userId: member.id, role: 'MEMBER' } })
  const agent = await createAgent()
  await prisma.projectAgent.create({ data: { projectId: project.id, agentId: agent.id } })
  const task = await makeTask(project.id, {
    assignedAgentId: agent.id, scheduleAt: DUE, scheduleNextDueAt: DUE, onBehalfOfUserId: member.id, scheduleSetByUserId: member.id,
  })
  const routine = await prisma.routine.create({ data: {
    projectId: project.id, title: 'Weekly summary', agentId: agent.id, onBehalfOfUserId: member.id,
    cron: '0 9 * * *', timezone: 'UTC', enabled: true, nextDueAt: DUE,
  } })
  return { member, project, agent, task, routine }
}

describe('the scheduler in a closed project @SR6 @SC-2315', () => {
  it('starts no task and fires no routine, and leaves both as they were', async () => {
    const c = await closedWithWorkDue()
    const [taskBefore, routineBefore] = await Promise.all([
      prisma.task.findUniqueOrThrow({ where: { id: c.task.id } }),
      prisma.routine.findUniqueOrThrow({ where: { id: c.routine.id } }),
    ])

    expect(await startSchedulesDue(NOW)).toBe(0)
    expect(await fireRoutinesDue(NOW)).toBe(0)

    expect(taskRunnerFake.taskRunner.runTask).not.toHaveBeenCalled()
    expect(dispatched.routines).toEqual([])
    expect(await prisma.task.findUniqueOrThrow({ where: { id: c.task.id } })).toEqual(taskBefore)
    expect(await prisma.routine.findUniqueOrThrow({ where: { id: c.routine.id } })).toEqual(routineBefore)
    expect(await prisma.routineRun.count({ where: { routineId: c.routine.id } })).toBe(0)
  })
})

describe('run dispatch in a closed project @SR6 @SC-2315', () => {
  it('refuses a task run as a closed project, not as lost access, and sends nothing to a site', async () => {
    await createUserWithRole('ADMIN')
    const c = await closedWithWorkDue()
    await expect(dispatchTaskRun(c.task.id, c.agent, 'person')).rejects.toMatchObject({ statusCode: 409, message: expect.stringMatching(/closed/) })
    expect(siteStore.dispatchedRuns).toEqual([])
  })
})
