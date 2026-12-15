/** A project's tasks and milestones share one number sequence, so a key names one thing (planning spec RM12). */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import { createMilestone } from '../planning/milestoneOperations'
import { getMilestoneByKey } from '../planning/milestoneReads'
import { createTask } from '../taskService'
import { ctx } from './projectsHarness'

async function world() {
  const person = await createUserWithRole('MEMBER')
  const project = await createProject({ accessLevel: 'PRIVATE' })
  await prisma.projectMember.create({ data: { projectId: project.id, userId: person.id } })
  const task = (title = 'A task') => createTask({
    projectId: project.id, title, origin: { onBehalfOfUserId: person.id, queuer: { kind: 'person', userId: person.id } } as never,
  })
  const milestone = (name = 'Live') => createMilestone({ projectId: project.id, name, date: '2026-12-31' }, ctx(person))
  return { person, project, task, milestone }
}

describe('one number sequence @SC-2420', () => {
  it('never gives a task a milestone\'s number, nor a milestone a task\'s', async () => {
    const { task, milestone } = await world()
    expect([(await task()).number, (await milestone()).number, (await milestone()).number, (await task()).number]).toEqual([1, 2, 3, 4])
  })

  it('counts each project apart', async () => {
    const a = await world()
    const b = await world()
    await a.task()
    expect((await b.milestone()).number).toBe(1)
  })

  it('gives each its own number and makes every one, when many are made at once', async () => {
    const { project, task, milestone } = await world()
    // The project's types are made on its first task; that race is taskTypes' own.
    await task()
    const made = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? task(`T${i}`) : milestone(`M${i}`))))
    expect(made.map(m => m.number).sort((x, y) => x - y)).toEqual([2, 3, 4, 5, 6, 7, 8, 9])
    const ranks = (await prisma.task.findMany({ where: { projectId: project.id }, select: { rank: true } })).map(t => t.rank)
    expect(new Set(ranks).size).toBe(ranks.length)
  })
})

describe('opening a milestone by its key @SC-2420', () => {
  it('answers the milestone, its key and its project', async () => {
    const { person, project, milestone } = await world()
    const made = await milestone('Spring sale')
    const opened = await getMilestoneByKey({ milestoneKey: `${project.key}-${made.number}` }, ctx(person))
    expect(opened).toMatchObject({ id: made.id, name: 'Spring sale', key: `${project.key}-1`, project: { id: project.id }, tasks: { cards: [], ungrouped: [] } })
  })

  it('answers one not found for a task\'s number, a number nobody has, no such project, and one they can\'t see', async () => {
    const { person, project, task, milestone } = await world()
    const stranger = await createUserWithRole('ADMIN')
    const t = await task()
    const m = await milestone()
    const refused = async (key: string, who: { id: string }) =>
      getMilestoneByKey({ milestoneKey: key }, ctx(who)).then(() => null, (e: { statusCode: number; message: string }) => [e.statusCode, e.message])
    const missing = await refused('NOPE-1', person)
    expect(missing).toEqual([404, 'Milestone not found'])
    expect(await refused(`${project.key}-${t.number}`, person)).toEqual(missing)
    expect(await refused(`${project.key}-99`, person)).toEqual(missing)
    expect(await refused(`${project.key}-${m.number}`, stranger)).toEqual(missing)
  })
})
