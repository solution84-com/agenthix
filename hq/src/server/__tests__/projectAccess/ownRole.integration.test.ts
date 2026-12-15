/**
 * A person's own role in a project (access.md A5, A6; adr-0232, adr-0062; spaces spec S9c). Nobody raises their own,
 * directly or through a team: an organisation admin takes the project over, which is recorded and told. And a project's
 * people change one at a time, so no change undoes another and an admin is always left.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))

import { prisma } from '../../../test/db'
import { createUserWithRole } from '../../../test/factories'
import { closeProject } from '../../../projects/closeProject'
import { addProjectMember, leaveProject, setProjectMemberRole } from '../../../projects/memberActions'
import { projectStanding } from '../../../projects/membership'
import { RAISING_ONESELF } from '../../../projects/ownRole'
import { takeOverProject } from '../../../projects/takeOver'
import { addTeamToProject, setProjectTeamRole } from '../../../org/teams/projectTeamActions'
import { createTeam, updateTeam } from '../../../org/teams/teamActions'
import { writePerson } from '../../../org/teams/writeThrough'
import { freshWorld, type ProjectWorld } from './world'

const as = (user: { id: string }) => ({ user }) as never
const roleOf = async (w: ProjectWorld, userId: string) => (await prisma.projectMember.findFirst({ where: { projectId: w.project.id, userId } }))?.role ?? null
const REFUSED = { statusCode: 403, message: RAISING_ONESELF }

describe('nobody raises their own role in a project @A5 @SC-2393', () => {
  const WAYS: Array<[string, (w: ProjectWorld) => Promise<{ me: { id: string }; raise: () => Promise<unknown> }>]> = [
    ['adding themselves where it is only open to them', async w => {
      await prisma.project.update({ where: { id: w.project.id }, data: { accessLevel: 'OPEN' } })
      return { me: w.orgOutsider, raise: () => addProjectMember({ projectId: w.project.id, userId: w.orgOutsider.id, role: 'ADMIN' }, as(w.orgOutsider)) }
    }],
    ['changing their own role', async w => ({ me: w.orgViewer, raise: () => setProjectMemberRole({ projectId: w.project.id, userId: w.orgViewer.id, role: 'PLANNER' }, as(w.orgViewer)) })],
    ['adding a team they are in', async w => {
      const team = await createTeam({ name: 'Growers', userIds: [w.orgViewer.id], agentIds: [] }, as(w.orgViewer))
      return { me: w.orgViewer, raise: () => addTeamToProject({ projectId: w.project.id, teamId: team.id, role: 'ADMIN' }, as(w.orgViewer)) }
    }],
    ["raising their team's role", async w => {
      const team = await createTeam({ name: 'Growers', userIds: [w.orgViewer.id], agentIds: [] }, as(w.orgViewer))
      await addTeamToProject({ projectId: w.project.id, teamId: team.id, role: 'VIEWER' }, as(w.people.admin))
      return { me: w.orgViewer, raise: () => setProjectTeamRole({ projectId: w.project.id, teamId: team.id, role: 'MEMBER' }, as(w.orgViewer)) }
    }],
    ['joining a team that works in it', async w => ({ me: w.orgViewer, raise: () => updateTeam({ id: w.team.id, userIds: [w.orgViewer.id] }, as(w.orgViewer)) })],
    ['joining one while the project is closed, for when it is reopened', async w => {
      await closeProject({ projectId: w.project.id }, as(w.people.admin))
      return { me: w.orgViewer, raise: () => updateTeam({ id: w.team.id, userIds: [w.orgViewer.id] }, as(w.orgViewer)) }
    }],
  ]
  it.each(WAYS)('%s', async (_name, prepare) => {
    const w = await freshWorld()
    const { me, raise } = await prepare(w)
    const before = [await roleOf(w, me.id), await prisma.teamPerson.count(), await prisma.projectTeam.findMany()]
    await expect(raise()).rejects.toMatchObject(REFUSED)
    expect([await roleOf(w, me.id), await prisma.teamPerson.count(), await prisma.projectTeam.findMany()]).toEqual(before)
    expect(await projectStanding(w.project.id, me.id)).toBe('none')
  })

  it('they lower it, change the roles of others, and take the project over, which is recorded and told', async () => {
    const w = await freshWorld()
    await setProjectMemberRole({ projectId: w.project.id, userId: w.people.viewer.id, role: 'MEMBER' }, as(w.orgViewer))
    expect(await roleOf(w, w.people.viewer.id)).toBe('MEMBER')
    await takeOverProject({ projectId: w.project.id }, as(w.orgViewer))
    expect(await roleOf(w, w.orgViewer.id)).toBe('ADMIN')
    expect(await prisma.projectChange.count({ where: { kind: 'TAKEN_OVER', byId: w.orgViewer.id } })).toBe(1)
    expect(await prisma.notification.count({ where: { type: 'project_taken_over' } })).toBeGreaterThan(0)
    await setProjectMemberRole({ projectId: w.project.id, userId: w.orgViewer.id, role: 'VIEWER' }, as(w.orgViewer))
    expect(await roleOf(w, w.orgViewer.id)).toBe('VIEWER')
  })
})

describe("a project's people change one at a time @A6 @SC-2393", () => {
  it("a demotion stands, whatever a team's change was doing at the same moment", async () => {
    const w = await freshWorld()
    const manager = await createUserWithRole('ADMIN')
    await addProjectMember({ projectId: w.project.id, userId: manager.id, role: 'ADMIN' }, as(w.people.admin))
    const team = await createTeam({ name: 'Growers', userIds: [w.member.id], agentIds: [] }, as(manager))
    await addTeamToProject({ projectId: w.project.id, teamId: team.id, role: 'VIEWER' }, as(w.people.admin))
    let leaving: Promise<unknown> | undefined
    await prisma.$transaction(async tx => {
      expect(await writePerson(tx, w.project.id, w.member.id, 'VIEWER')).toMatchObject({ before: 'MEMBER', after: 'VIEWER' })
      leaving = updateTeam({ id: team.id, userIds: [] }, as(manager))
      await new Promise(resolve => setTimeout(resolve, 1500))
    }, { timeout: 10_000 })
    await leaving
    expect(await roleOf(w, w.member.id)).toBe('VIEWER')
  })

  it('of two admins going at once, one stays', async () => {
    const w = await freshWorld()
    await setProjectMemberRole({ projectId: w.project.id, userId: w.member.id, role: 'ADMIN' }, as(w.people.admin))
    const went = await Promise.allSettled([
      leaveProject({ projectId: w.project.id }, as(w.people.admin)),
      setProjectMemberRole({ projectId: w.project.id, userId: w.member.id, role: 'PLANNER' }, as(w.member)),
    ])
    expect(went.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(await prisma.projectMember.count({ where: { projectId: w.project.id, role: 'ADMIN' } })).toBe(1)
  })

  it('a task is added to the project meanwhile', async () => {
    const w = await freshWorld()
    await prisma.$transaction(async tx => {
      await writePerson(tx, w.project.id, w.member.id, 'PLANNER')
      await prisma.milestone.create({ data: { projectId: w.project.id, number: 90, name: 'Harvest', date: new Date('2027-01-01') } })
    }, { timeout: 3_000 })
    expect(await prisma.milestone.count({ where: { number: 90 } })).toBe(1)
  })
})
