/** Who sees a project's tasks, who plans them, and that neither opens its work (adr-0231, adr-0232; access.md A1, A5, A6a). */
import { afterEach, describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createTeamSpace, createTestTask, createUserWithRole, joinSpaceAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { setDemoModeForTests } from '../../demo/demoMode'
import { writePerson } from '../../org/teams/writeThrough'
import { entitledProjectsFilter, isProjectMember, projectReaders, projectStanding } from '../membership'
import { mayPlanInProject, planProjectsFilter, requireMayPlan, requireSeesTask, taskProjectsFilter, taskStanding } from '../taskAccess'

type Role = 'ADMIN' | 'MEMBER' | 'PLANNER' | 'VIEWER'
const withRole = async (projectId: string, role: Role | null) => {
  const person = await createUserWithRole('MEMBER')
  if (role) await prisma.projectMember.create({ data: { projectId, userId: person.id, role } })
  return person
}
const listed = async (where: object, projectId: string) => (await prisma.project.count({ where: { AND: [{ id: projectId }, where] } })) === 1
const refusal = (p: Promise<unknown>) => p.then(() => null, (e: { statusCode: number; message: string }) => [e.statusCode, e.message] as const)

afterEach(() => setDemoModeForTests(null))

describe('a role opens its tasks or its work @SC-2383 @SC-2384', () => {
  it.each([
    ['ADMIN', 'manages', 'works'], ['MEMBER', 'manages', 'works'], ['PLANNER', 'plans', 'none'], ['VIEWER', 'views', 'none'], [null, 'none', 'none'],
  ] as const)('%s: its tasks %s, its work %s', async (role, tasks, work) => {
    const project = await createProject({ accessLevel: 'PRIVATE' })
    const person = await withRole(project.id, role)
    expect([await taskStanding(project.id, person.id), await projectStanding(project.id, person.id)]).toEqual([tasks, work])
    // Each filter is the same rule as its check.
    expect(await listed(taskProjectsFilter(person.id), project.id)).toBe(tasks !== 'none')
    expect(await listed(planProjectsFilter(person.id), project.id)).toBe(await mayPlanInProject(project.id, person.id))
    expect(await listed(entitledProjectsFilter(person.id), project.id)).toBe(await isProjectMember(project.id, person.id))
    expect(await projectReaders(project.id)).toEqual(work === 'none' ? [] : [person.id])
  })

  it.each(['ADMIN', 'PLANNER', 'VIEWER'] as const)('closed, its %s only sees its tasks', async (role) => {
    const project = await createProject({ accessLevel: 'PRIVATE', closedAt: new Date() })
    const person = await withRole(project.id, role)
    expect(await taskStanding(project.id, person.id)).toBe('views')
    expect(await projectStanding(project.id, person.id)).toBe(role === 'ADMIN' ? 'reads' : 'none')
    expect(await listed(planProjectsFilter(person.id), project.id)).toBe(false)
  })
})

describe('who can see its tasks @AS15 @SC-2404', () => {
  it('open to its space: its people see them and do none of the work; made narrower, they lose them at once', async () => {
    const space = await createTeamSpace()
    const [inside, outside] = [await withRole('', null), await withRole('', null)]
    await joinSpaceAs(space.id, inside.id)
    const project = await createProject({ accessLevel: 'SPACE', spaceId: space.id })
    expect([await taskStanding(project.id, inside.id), await taskStanding(project.id, outside.id)]).toEqual(['views', 'none'])
    expect(await projectStanding(project.id, inside.id)).toBe('none')
    expect(await listed(taskProjectsFilter(outside.id), project.id)).toBe(false)
    await prisma.project.update({ where: { id: project.id }, data: { accessLevel: 'PRIVATE' } })
    expect(await taskStanding(project.id, inside.id)).toBe('none')
  })

  it('open to the organisation: everyone sees them, and a role they hold still counts', async () => {
    const project = await createProject({ accessLevel: 'OPEN' })
    const [anyone, planner] = [await withRole(project.id, null), await withRole(project.id, 'PLANNER')]
    expect([await taskStanding(project.id, anyone.id), await taskStanding(project.id, planner.id)]).toEqual(['views', 'plans'])
    expect(await projectStanding(project.id, anyone.id)).toBe('none')
  })

  it("never opens a person's own project, whatever its stored level or its rows @SC-2405", async () => {
    const owner = await createUserWithRole('MEMBER')
    const project = await createProject({ accessLevel: 'OPEN', personalOwnerId: owner.id })
    const other = await withRole(project.id, 'ADMIN')
    expect([await taskStanding(project.id, owner.id), await taskStanding(project.id, other.id)]).toEqual(['manages', 'none'])
    expect(await listed(taskProjectsFilter(other.id), project.id)).toBe(false)
    expect(await listed(planProjectsFilter(other.id), project.id)).toBe(false)
  })
})

describe('what a refusal says @AS8 @SC-2387', () => {
  it("a task they can't see and one that doesn't exist answer the same", async () => {
    const project = await createProject({ accessLevel: 'PRIVATE' })
    const stranger = await withRole(project.id, null)
    const task = await createTestTask({ data: { title: 'T', projectId: project.id, number: 1, onBehalfOfUserId: 'x' } })
    const missing = await refusal(requireSeesTask('no-such-task', stranger.id))
    expect(missing).toEqual([404, 'Task not found'])
    expect(await refusal(requireSeesTask(task.id, stranger.id))).toEqual(missing)
  })

  it('a Viewer is told which role planning takes; a stranger, that there is no such project', async () => {
    const project = await createProject({ accessLevel: 'PRIVATE' })
    const [viewer, stranger, planner] = [await withRole(project.id, 'VIEWER'), await withRole(project.id, null), await withRole(project.id, 'PLANNER')]
    expect(await refusal(requireMayPlan(project.id, viewer.id, 'Adding a task'))).toEqual([403, expect.stringContaining('needs the Planner, Member or Admin role')])
    expect(await refusal(requireMayPlan(project.id, stranger.id, 'Adding a task'))).toEqual([404, 'Project not found'])
    expect(await refusal(requireMayPlan(project.id, planner.id, 'Adding a task'))).toBeNull()
  })
})

describe('through a team @AS11 @SC-2384', () => {
  it('a team that gives Planner gives the higher of the two, and takes it back when it leaves', async () => {
    const project = await createProject({ accessLevel: 'PRIVATE' })
    const team = await prisma.team.create({ data: { name: 'Leads', purpose: 'Plan' } })
    for (const [own, together] of [['VIEWER', 'PLANNER'], ['MEMBER', 'MEMBER']] as const) {
      const person = await withRole(project.id, own)
      await prisma.teamPerson.create({ data: { teamId: team.id, userId: person.id } })
      await prisma.projectTeam.upsert({ where: { projectId_teamId: { projectId: project.id, teamId: team.id } }, update: {}, create: { projectId: project.id, teamId: team.id, role: 'PLANNER' } })
      const role = async () => (await prisma.projectMember.findUniqueOrThrow({ where: { projectId_userId: { projectId: project.id, userId: person.id } } })).role
      await prisma.$transaction(tx => writePerson(tx, project.id, person.id))
      expect(await role()).toBe(together)
      await prisma.teamPerson.deleteMany({ where: { userId: person.id } })
      await prisma.$transaction(tx => writePerson(tx, project.id, person.id))
      expect(await role()).toBe(own)
    }
  })
})

describe('the live demo @AS14 @SC-2402', () => {
  it('its visitors, the sample projects\' Viewers, read the work; a Planner there and anyone elsewhere do not', async () => {
    const project = await createProject({ accessLevel: 'PRIVATE' })
    const [viewer, planner] = [await withRole(project.id, 'VIEWER'), await withRole(project.id, 'PLANNER')]
    setDemoModeForTests(true)
    expect([await projectStanding(project.id, viewer.id), await projectStanding(project.id, planner.id)]).toEqual(['reads', 'none'])
    expect(await listed(entitledProjectsFilter(viewer.id), project.id)).toBe(true)
    setDemoModeForTests(false)
    expect(await projectStanding(project.id, viewer.id)).toBe('none')
  })
})
