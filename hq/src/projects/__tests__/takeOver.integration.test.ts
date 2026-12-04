/**
 * Org admins as the fail-safe (spaces spec S9b, S9c; SR13), against the real test DB. An org admin outside a project
 * sees only that it exists — name, key, space, admins, member count, last activity — and every read and act inside it
 * is refused until they take it over. Taking over is one visible act: they become an admin, it is recorded, each
 * member is told, and the member list shows them. A personal project is never shown and offers no take-over; nobody
 * but an org admin, and no agent's run, takes a project over.
 *
 * The checks after a take-over are reads only, so they hold on a closed project too.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createUser, createUserWithRole, createProject, createTeamSpace, ensureExecutionSite } from '../../test/factories'
import { makeTask } from './projectsHarness'

const channel = vi.hoisted(() => ({ isOnline: vi.fn(), request: vi.fn() }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: channel }))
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
import { getOrgAdminProjectFacts, getProjectFacts } from '../orgAdminFacts'
import { addProjectMember, setProjectMemberRole, joinProject, setProjectAccessLevel } from '../memberActions'
import { listPeopleForProject } from '../memberQueries'
import { getProjectMemberList } from '../memberListQuery'
import { getProjectPreview, getProjectPanelRows } from '../projectPreview'
import { requireProjectVisible } from '../resourceEntitlement'
import { entitledProjectsFilter, isProjectMember, projectRole, requireMayWorkInProject, requireProjectAdmin } from '../membership'
import { operations } from '../../server/controlplane/operations'
import { CONTROL_PLANE_TOOLS } from '../../server/controlplane/toolSchemas'

const as = (user: { id: string } | null) => ({ user }) as any

beforeEach(async () => {
  channel.isOnline.mockReset().mockReturnValue(false)
  await ensureExecutionSite()
})

/** A private project in Finance, with its admin, a member and a viewer; an org admin outside it; and a bystander. */
async function audit() {
  const space = await createTeamSpace({ name: 'Finance', key: `finance-${Math.random().toString(36).slice(2, 8)}` })
  const [admin, member, viewer, orgAdmin, neither, left] = await Promise.all([
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
    createUserWithRole('ADMIN'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
  ])
  const project = await createProject({ name: '2027 audit', accessLevel: 'PRIVATE', spaceId: space.id, description: 'Secret plans' })
  await prisma.projectMember.createMany({ data: [
    { projectId: project.id, userId: admin.id, role: 'ADMIN' },
    { projectId: project.id, userId: member.id, role: 'MEMBER' },
    { projectId: project.id, userId: viewer.id, role: 'VIEWER' },
    { projectId: project.id, userId: left.id, role: 'MEMBER' },
  ] })
  await prisma.user.update({ where: { id: left.id }, data: { deactivatedAt: new Date() } })
  // Finance's own admin, who is in none of its projects; and a guest, in another Finance project only.
  const [spaceAdmin, guest] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  await prisma.spaceMember.create({ data: { spaceId: space.id, userId: spaceAdmin.id, role: 'ADMIN' } })
  const launch = await createProject({ name: 'Launch costing', accessLevel: 'PRIVATE', spaceId: space.id })
  await prisma.projectMember.create({ data: { projectId: launch.id, userId: guest.id, role: 'ADMIN' } })
  return { space, admin, member, viewer, orgAdmin, neither, left, spaceAdmin, guest, project }
}

/** Every gate a read or act inside the project passes through, from this person. */
async function everyReadAndActRefused(projectId: string, userId: string) {
  const ctx = as({ id: userId })
  await expect(requireProjectVisible(projectId, userId)).rejects.toMatchObject({ statusCode: 404 })
  await expect(requireMayWorkInProject(projectId, userId, 'Writing a task')).rejects.toMatchObject({ statusCode: 403 })
  await expect(requireProjectAdmin(projectId, userId, 'Renaming')).rejects.toMatchObject({ statusCode: 403 })
  await expect(getProjectPreview({ projectId }, ctx)).rejects.toMatchObject({ statusCode: 404 })
  await expect(getProjectPanelRows({ projectId }, ctx)).rejects.toMatchObject({ statusCode: 404 })
  await expect(getProjectMemberList({ projectId }, ctx)).rejects.toMatchObject({ statusCode: 404 })
  await expect(listPeopleForProject({ projectId }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(joinProject({ projectId }, ctx)).rejects.toBeDefined()
  await expect(addProjectMember({ projectId, userId, role: 'ADMIN' }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(setProjectAccessLevel({ projectId, accessLevel: 'OPEN' }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  expect(await isProjectMember(projectId, userId)).toBe(false)
  expect(await prisma.project.count({ where: { id: projectId, ...entitledProjectsFilter(userId) } })).toBe(0)
}

describe('an org admin sees that every project exists, never its work (S9b) @SR13 @SC-2300 @SC-2318', () => {
  it('names, keys, space, admins, member count and last activity only', async () => {
    const { orgAdmin, project, space, admin } = await audit()
    await makeTask(project.id, { title: 'Review the ledger' })

    const facts = await getOrgAdminProjectFacts(undefined, as(orgAdmin))
    const fact = facts.find(f => f.id === project.id)!
    expect(Object.keys(fact).sort()).toEqual(['admins', 'closedAt', 'id', 'key', 'lastActivityAt', 'memberCount', 'name', 'space'])
    expect(fact).toMatchObject({ name: '2027 audit', key: project.key, space: { id: space.id, name: 'Finance' }, memberCount: 3 })
    expect(fact.admins.map(a => a.userId)).toEqual([admin.id])
    expect(fact.lastActivityAt).toBeInstanceOf(Date)
    expect(JSON.stringify(facts)).not.toMatch(/Secret plans|Review the ledger/)
    await expect(getProjectFacts({ key: project.key }, as(orgAdmin))).resolves.toMatchObject({ id: project.id })
  })

  it('never shows a personal project, and refuses anyone who is not an org admin', async () => {
    const { orgAdmin, member, neither } = await audit()
    const dana = await createUserWithRole('MEMBER')
    const personal = await createProject({ name: 'Personal', personalOwnerId: dana.id })
    await prisma.projectMember.create({ data: { projectId: personal.id, userId: dana.id, role: 'ADMIN' } })

    expect((await getOrgAdminProjectFacts(undefined, as(orgAdmin))).map(f => f.id)).not.toContain(personal.id)
    await expect(getProjectFacts({ key: personal.key }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    for (const who of [member, neither]) {
      await expect(getOrgAdminProjectFacts(undefined, as(who))).rejects.toMatchObject({ statusCode: 403 })
    }
  })

  it('shows nothing of it to a space admin, a guest in another of its space\'s projects, a member or someone in nothing', async () => {
    const { spaceAdmin, guest, member, neither, project } = await audit()
    for (const who of [spaceAdmin, guest, member, neither]) {
      await expect(getOrgAdminProjectFacts(undefined, as(who))).rejects.toMatchObject({ statusCode: 403 })
      await expect(getProjectFacts({ key: project.key }, as(who))).rejects.toMatchObject({ statusCode: 403 })
    }
  })

  it('before a take-over, every read and act inside it is refused for the org admin, as for anyone outside it', async () => {
    const { orgAdmin, neither, spaceAdmin, guest, project } = await audit()
    for (const who of [orgAdmin, neither, spaceAdmin, guest]) await everyReadAndActRefused(project.id, who.id)
  })

  it('an org admin cannot change its people from outside, nor add themselves quietly @SC-593', async () => {
    const { orgAdmin, member, project } = await audit()
    await expect(setProjectMemberRole({ projectId: project.id, userId: member.id, role: 'ADMIN' }, as(orgAdmin)))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect(addProjectMember({ projectId: project.id, userId: orgAdmin.id }, as(orgAdmin)))
      .rejects.toThrow(/taking it over/)
    expect(await projectRole(project.id, orgAdmin.id)).toBeNull()
  })
})

describe('take over administration (S9c) @SR13 @SC-2318', () => {
  it('makes them an admin, records it, tells each member, and the member list shows them', async () => {
    const { orgAdmin, admin, member, viewer, left, project } = await audit()

    await expect(takeOverProject({ projectId: project.id }, as(orgAdmin)))
      .resolves.toEqual({ ok: true, key: project.key, alreadyAdmin: false })

    expect(await projectRole(project.id, orgAdmin.id)).toBe('ADMIN')
    const changes = await prisma.projectChange.findMany({ where: { projectId: project.id } })
    expect(changes).toHaveLength(1)
    expect(changes[0]).toMatchObject({ kind: 'TAKEN_OVER', byId: orgAdmin.id })
    const told = await prisma.notification.findMany({ where: { type: 'project_taken_over' } })
    expect(told.map(n => n.userId).sort()).toEqual([admin.id, member.id, viewer.id].sort())
    for (const n of told) {
      expect(n).toMatchObject({ actorId: orgAdmin.id, actionUrl: `/projects/${project.key}?tool=members` })
      expect(n.title).toContain('2027 audit')
    }
    expect(told.map(n => n.userId)).not.toContain(left.id)

    await expect(requireProjectVisible(project.id, orgAdmin.id)).resolves.toBeUndefined()
    const list = await getProjectMemberList({ projectId: project.id }, as(orgAdmin))
    expect(list.rows.find(r => r.id === orgAdmin.id)).toMatchObject({ kind: 'person', role: 'ADMIN' })
    // Now in it, the project leaves their list of projects they are not in.
    expect((await getOrgAdminProjectFacts(undefined, as(orgAdmin))).map(f => f.id)).not.toContain(project.id)
  })

  it('does nothing more for someone already its admin', async () => {
    const { orgAdmin, project } = await audit()
    await takeOverProject({ projectId: project.id }, as(orgAdmin))
    await expect(takeOverProject({ projectId: project.id }, as(orgAdmin))).resolves.toMatchObject({ alreadyAdmin: true })
    expect(await prisma.projectChange.count({ where: { projectId: project.id } })).toBe(1)
  })

  it('is refused for anyone who is not an org admin: a member, a viewer, a space admin, a guest, someone in nothing', async () => {
    const { member, viewer, neither, spaceAdmin, guest, project } = await audit()
    for (const who of [member, viewer, neither, spaceAdmin, guest]) {
      await expect(takeOverProject({ projectId: project.id }, as(who))).rejects.toMatchObject({ statusCode: 403 })
    }
    await expect(takeOverProject({ projectId: project.id }, as(null))).rejects.toMatchObject({ statusCode: 401 })
    expect(await prisma.projectChange.count()).toBe(0)
    expect(await projectRole(project.id, neither.id)).toBeNull()
  })

  it('a personal project offers no take-over: it answers as a missing one', async () => {
    const orgAdmin = await createUserWithRole('ADMIN')
    const dana = await createUser()
    const personal = await createProject({ personalOwnerId: dana.id })
    await expect(takeOverProject({ projectId: personal.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404, message: 'Project not found' })
    await expect(takeOverProject({ projectId: crypto.randomUUID() }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404, message: 'Project not found' })
    expect(await prisma.projectMember.count({ where: { projectId: personal.id, userId: orgAdmin.id } })).toBe(0)
    expect(await prisma.projectChange.count()).toBe(0)
  })

  it("is a person's act only: no operation or tool an agent's run reaches takes a project over", () => {
    const names = [...Object.keys(operations), ...CONTROL_PLANE_TOOLS.map(t => t.name)]
    expect(names.filter(n => /take.?over|takeover/i.test(n))).toEqual([])
    expect(names.length).toBeGreaterThan(10)
  })
})
