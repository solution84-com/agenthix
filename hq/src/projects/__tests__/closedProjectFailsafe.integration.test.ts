/**
 * The fail-safe works on a closed project too (spaces spec S18; SR6 with SR13 and SR14), against the real test
 * database. An org admin outside a closed private project reads and does nothing in it until they take it over; the
 * take-over is recorded, its members told, the member list shows them, and they can then reopen it. Removing the last
 * admin of a closed private project, with other members or with none, makes the org admin its admin by a recorded
 * take-over, and the person's access ends. Close never blocks either.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createUserWithRole, createProject, createTeamSpace, ensureExecutionSite } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { takeOverProject } from '../takeOver'
import { closeProject, reopenProject } from '../closeProject'
import { getProjectMemberList } from '../memberListQuery'
import { requireProjectVisible } from '../resourceEntitlement'
import { isProjectMember, projectRole, projectStanding, requireMayWorkInProject, requireProjectAdmin } from '../membership'
import { removePerson } from '../../settings/leaving'
import { createInvite } from '../../auth/actions'
import { LOST_ACCESS_REASON } from '../../agents/taskExecutionReasons'
import { makeTask } from './projectsHarness'

const as = (user: { id: string }) => ({ user }) as any

beforeEach(async () => {
  await ensureExecutionSite()
})

/** A closed private project in Finance with its admin and a member; an org admin outside it. */
async function closedAudit() {
  const space = await createTeamSpace({ name: 'Finance', key: `finance-${Math.random().toString(36).slice(2, 8)}` })
  const [admin, member, orgAdmin] = await Promise.all([
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('ADMIN'),
  ])
  const project = await createProject({ name: '2027 audit', accessLevel: 'PRIVATE', spaceId: space.id })
  await prisma.projectMember.createMany({ data: [
    { projectId: project.id, userId: admin.id, role: 'ADMIN' },
    { projectId: project.id, userId: member.id, role: 'MEMBER' },
  ] })
  await closeProject({ projectId: project.id }, as(admin))
  return { space, admin, member, orgAdmin, project }
}

describe('take-over on a closed project @SR13 @SR6 @SC-2315 @SC-2318', () => {
  it('refuses every read and act before; after, the org admin is an admin, recorded, its members told and listed, and may reopen it', async () => {
    const c = await closedAudit()
    await expect(requireProjectVisible(c.project.id, c.orgAdmin.id)).rejects.toMatchObject({ statusCode: 404 })
    await expect(requireMayWorkInProject(c.project.id, c.orgAdmin.id, 'Writing a task')).rejects.toMatchObject({ statusCode: 403 })
    await expect(requireProjectAdmin(c.project.id, c.orgAdmin.id, 'Renaming')).rejects.toMatchObject({ statusCode: 403 })
    await expect(getProjectMemberList({ projectId: c.project.id }, as(c.orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    await expect(reopenProject({ projectId: c.project.id }, as(c.orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    expect(await isProjectMember(c.project.id, c.orgAdmin.id)).toBe(false)

    await takeOverProject({ projectId: c.project.id }, as(c.orgAdmin))

    expect(await projectRole(c.project.id, c.orgAdmin.id)).toBe('ADMIN')
    expect(await prisma.projectChange.count({ where: { projectId: c.project.id, kind: 'TAKEN_OVER', byId: c.orgAdmin.id } })).toBe(1)
    const told = await prisma.notification.findMany({ where: { type: 'project_taken_over' }, select: { userId: true } })
    expect(told.map(n => n.userId).sort()).toEqual([c.admin.id, c.member.id].sort())
    const list = await getProjectMemberList({ projectId: c.project.id }, as(c.orgAdmin))
    expect(JSON.stringify(list)).toContain(c.orgAdmin.id)
    // Still closed: they read it, and change nothing in it but by reopening it.
    expect(await projectStanding(c.project.id, c.orgAdmin.id)).toBe('reads')
    await expect(requireProjectAdmin(c.project.id, c.orgAdmin.id, 'Renaming')).rejects.toThrow(/closed/)
    await reopenProject({ projectId: c.project.id }, as(c.orgAdmin))
    expect(await projectStanding(c.project.id, c.orgAdmin.id)).toBe('works')
  })
})

describe('Remove on a closed project @SR14 @SR6 @SC-2320', () => {
  it('hands each closed project the person was last admin of to the org admin, by a recorded take-over, and their access ends', async () => {
    const c = await closedAudit()
    const alone = await createProject({ name: 'Board pack', accessLevel: 'PRIVATE', spaceId: c.space.id })
    await prisma.projectMember.create({ data: { projectId: alone.id, userId: c.admin.id, role: 'ADMIN' } })
    await closeProject({ projectId: alone.id }, as(c.admin))
    // A closed project the org admin is in, where tasks are done on the person's behalf: asked nothing, they wait.
    const talks = await createProject({ name: 'Conference talks', accessLevel: 'PRIVATE', spaceId: c.space.id })
    await prisma.projectMember.createMany({ data: [
      { projectId: talks.id, userId: c.member.id, role: 'ADMIN' },
      { projectId: talks.id, userId: c.admin.id, role: 'MEMBER' },
      { projectId: talks.id, userId: c.orgAdmin.id, role: 'MEMBER' },
    ] })
    const agent = await createAgent()
    const open = await Promise.all([c.project.id, talks.id].map(projectId => makeTask(projectId, { state: 'TODO', onBehalfOfUserId: c.admin.id, assignedAgentId: agent.id })))
    await closeProject({ projectId: talks.id }, as(c.member))

    // The take-over is the one choice relied on; built apart so the call holds whether or not the choice is asked.
    const args = { userId: c.admin.id, nextAdmins: [c.project.id, alone.id].map(projectId => ({ projectId, userId: c.orgAdmin.id })) }
    await removePerson(args, as(c.orgAdmin))

    for (const task of open) {
      expect(await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({
        onBehalfOfUserId: c.admin.id, runState: 'RUN_BLOCKED', runStateReason: LOST_ACCESS_REASON,
      })
    }

    for (const projectId of [c.project.id, alone.id]) {
      expect(await projectRole(projectId, c.orgAdmin.id)).toBe('ADMIN')
      expect(await isProjectMember(projectId, c.admin.id)).toBe(false)
      expect(await prisma.projectChange.count({ where: { projectId, kind: 'TAKEN_OVER', byId: c.orgAdmin.id } })).toBe(1)
      expect((await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).closedAt).not.toBeNull()
    }
    expect((await prisma.user.findUniqueOrThrow({ where: { id: c.admin.id } })).deactivatedAt).not.toBeNull()
    // The member who stays is told of the take-over; nobody is named to the org admin beyond what the act returned.
    expect(await prisma.notification.count({ where: { type: 'project_taken_over', userId: c.member.id } })).toBe(1)
  })
})

describe('a closed project takes no new members by invitation', () => {
  it('refuses an invitation naming it', async () => {
    const c = await closedAudit()
    await prisma.projectMember.create({ data: { projectId: c.project.id, userId: c.orgAdmin.id, role: 'ADMIN' } })
    const entities = { Project: prisma.project, UserSettings: prisma.userSettings, Invite: prisma.invite }
    await expect(createInvite({ role: 'MEMBER', projectIds: [c.project.id] }, { user: c.orgAdmin, entities } as any))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/closed/) })
  })
})
