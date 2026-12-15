/** A task's type is a label: whatever it is, the task may be a parent, run, be in a sprint and have a milestone, and changing it carries the status across by task state. */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createProject, createUserWithRole, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import { runTask } from '../actions'
import { updateTaskPlan } from '../planOperations'
import { moveTask } from '../taskColumnService'
import { planIntoSprint } from '../projectSprintService'
import { ensureBuiltInTaskTypes } from '../taskTypes'
import { createTaskType } from '../taskTypeService'
import { ctx, makeTask } from './projectsHarness'

describe('a task of any type @SC-2424', () => {
  async function world() {
    const owner = await createUserWithRole('MEMBER')
    const agent = await createAgent()
    const project = await createProject({ accessLevel: 'PRIVATE' })
    await joinProjectAs(project.id, owner.id, 'MEMBER')
    const builtIn = await ensureBuiltInTaskTypes(project.id)
    const bug = await createTaskType({ projectId: project.id, name: 'Bug' })
    const sprint = await prisma.sprint.create({ data: { projectId: project.id, number: 1, startDate: new Date('2026-10-05'), finishDate: new Date('2026-10-18') } })
    const milestone = await prisma.milestone.create({ data: { projectId: project.id, number: 900, name: 'Spring' } })
    const types = { Task: builtIn.TASK, Epic: builtIn.EPIC, Initiative: builtIn.INITIATIVE, Bug: bug.id }
    return { owner, agent, project, sprint, milestone, types }
  }
  const fresh = (id: string) => prisma.task.findUniqueOrThrow({ where: { id } })

  it.each(['Task', 'Epic', 'Initiative', 'Bug'] as const)('as a %s may be a parent, run, be in a sprint and have a milestone', async (name) => {
    const w = await world()
    const task = await makeTask(w.project.id, { typeId: w.types[name], assignedAgentId: w.agent.id, state: 'TODO', onBehalfOfUserId: w.owner.id })
    const child = await makeTask(w.project.id, { onBehalfOfUserId: w.owner.id })
    await updateTaskPlan({ taskId: child.id, parentId: task.id }, ctx(w.owner))
    expect((await fresh(child.id)).parentId).toBe(task.id)
    await updateTaskPlan({ taskId: task.id, milestoneId: w.milestone.id }, ctx(w.owner))
    expect((await fresh(task.id)).milestoneId).toBe(w.milestone.id)
    await planIntoSprint(w.sprint.id, [task.id])
    expect((await fresh(task.id)).sprintId).toBe(w.sprint.id)
    await runTask({ taskId: task.id }, ctx(w.owner))
    expect((await fresh(task.id)).runState).toBe('RUN_QUEUED')
  })

  it('changing the type carries the status across by task state, and keeps the plan', async () => {
    const w = await world()
    const task = await makeTask(w.project.id, { typeId: w.types.Task, state: 'IN_PROGRESS', onBehalfOfUserId: w.owner.id, milestoneId: w.milestone.id })
    const inProgress = await prisma.typeColumn.findFirstOrThrow({ where: { typeId: w.types.Task, state: 'IN_PROGRESS' } })
    await prisma.task.update({ where: { id: task.id }, data: { columnId: inProgress.id } })
    for (const name of ['Epic', 'Initiative', 'Bug', 'Task'] as const) {
      await moveTask(task.id, { typeId: w.types[name] })
      const now = await fresh(task.id)
      const column = await prisma.typeColumn.findUniqueOrThrow({ where: { id: now.columnId! } })
      expect([now.typeId, now.state, column.typeId, column.state]).toEqual([w.types[name], 'IN_PROGRESS', w.types[name], 'IN_PROGRESS'])
      expect(now.milestoneId).toBe(w.milestone.id)
    }
  })
})
