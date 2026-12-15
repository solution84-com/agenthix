/**
 * Open to the space (spaces spec S14, S15; SR3), against the real test DB. A project open to Finance is visible
 * to Finance's members, its admins included, and to nobody else; nobody joins it by themselves (adr-0232): a Shop member outside Finance, a guest in
 * another Finance project, someone in nothing, and an org admin outside Finance, who sees only its facts. A personal
 * project is never open, whatever level it holds. `isOpenTo` and its filter form agree for every one of them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createUserWithRole, createProject, createTeamSpace, ensureExecutionSite, joinSpaceAs } from '../../test/factories'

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

import { isOpenTo, openToFilter, isPrivate, OPEN_TO_SELECT } from '../openTo'
import { isProjectVisibleTo, mayManageProjectPeople, projectRole } from '../membership'
import { getProjects } from '../queries'
import { getProjectCards } from '../projectCardQueries'
import { getProjectPreview } from '../projectPreview'
import { joinProject, setProjectAccessLevel } from '../memberActions'
import { getOrgAdminProjectFacts } from '../orgAdminFacts'
import { createInvite } from '../../auth/actions'
import { getProjectMemberList } from '../memberListQuery'
import { getProjectPeople } from '../projectPeopleQueries'
import { withStatedClientVersion } from '../../server/clientScope'
import { getOrgPerson } from '../../settings/orgPeopleQueries'

const as = (user: { id: string }) => ({ user, entities: { Project: prisma.project, Invite: prisma.invite, UserSettings: prisma.userSettings } }) as any

beforeEach(async () => {
  channel.isOnline.mockReset().mockReturnValue(false)
  await ensureExecutionSite()
})

const tag = () => Math.random().toString(36).slice(2, 8)

/** Launch costing, open to Finance; Finance's people and everyone around it. */
async function finance() {
  const [space, shop] = await Promise.all([
    createTeamSpace({ name: 'Finance', key: `finance-${tag()}` }),
    createTeamSpace({ name: 'Shop', key: `shop-${tag()}` }),
  ])
  const [lead, member, spaceAdmin, shopMember, guest, neither, orgAdmin, orgAdminInFinance] = await Promise.all([
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('ADMIN'), createUserWithRole('ADMIN'),
  ])
  await Promise.all([
    joinSpaceAs(space.id, member.id), joinSpaceAs(space.id, spaceAdmin.id, 'ADMIN'), joinSpaceAs(space.id, orgAdminInFinance.id),
    joinSpaceAs(space.id, lead.id), joinSpaceAs(shop.id, shopMember.id, 'ADMIN'),
  ])
  const project = await createProject({ name: 'Launch costing', accessLevel: 'SPACE', spaceId: space.id })
  await prisma.projectMember.create({ data: { projectId: project.id, userId: lead.id, role: 'ADMIN' } })
  // The guest is in another Finance project only, not in Finance.
  const audit = await createProject({ name: '2027 audit', accessLevel: 'PRIVATE', spaceId: space.id })
  await prisma.projectMember.create({ data: { projectId: audit.id, userId: guest.id, role: 'MEMBER' } })
  return { space, shop, project, audit, lead, member, spaceAdmin, shopMember, guest, neither, orgAdmin, orgAdminInFinance }
}

async function listedTo(userId: string): Promise<string[]> {
  return (await getProjects(undefined, as({ id: userId }))).map(p => p.id)
}

async function openByFilter(projectId: string, userId: string): Promise<boolean> {
  return (await prisma.project.count({ where: { AND: [{ id: projectId }, openToFilter(userId)] } })) === 1
}

describe('open to the space reaches only the space\'s members (S14, S15) @SR3 @SC-590 @SC-2312', () => {
  it('is visible to a Finance member and a Finance space admin, who do not join it by themselves', async () => {
    const { project, member, spaceAdmin } = await finance()
    for (const who of [member, spaceAdmin]) {
      expect(await listedTo(who.id)).toContain(project.id)
      expect(JSON.stringify(await getProjectCards(undefined, as(who)))).toContain(project.id)
      const preview = await getProjectPreview({ key: project.key }, as(who))
      expect(preview).toMatchObject({ isMember: false, canJoin: false, project: { accessLevel: 'SPACE' } })
      await expect(joinProject({ projectId: project.id }, as(who))).rejects.toMatchObject({ statusCode: 403 })
      expect(await projectRole(project.id, who.id)).toBeNull()
    }
  })

  it('is invisible to a Shop member, a guest in another Finance project and someone in nothing: Not found', async () => {
    const { project, shopMember, guest, neither } = await finance()
    for (const who of [shopMember, guest, neither]) {
      expect(await listedTo(who.id)).not.toContain(project.id)
      expect(JSON.stringify(await getProjectCards(undefined, as(who)))).not.toContain(project.id)
      await expect(getProjectPreview({ projectId: project.id }, as(who))).rejects.toMatchObject({ statusCode: 404 })
      await expect(getProjectPreview({ key: project.key }, as(who))).rejects.toMatchObject({ statusCode: 404 })
      await expect(joinProject({ projectId: project.id }, as(who))).rejects.toMatchObject({ statusCode: 404, message: 'Project not found' })
      expect(await projectRole(project.id, who.id)).toBeNull()
    }
  })

  it('an org admin outside Finance sees its facts only: no listing as open, no preview, no join, no people to manage', async () => {
    const { project, orgAdmin } = await finance()
    expect(await listedTo(orgAdmin.id)).not.toContain(project.id)
    expect((await getOrgAdminProjectFacts(undefined, as(orgAdmin))).map(f => f.id)).toContain(project.id)
    await expect(getProjectPreview({ projectId: project.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    await expect(joinProject({ projectId: project.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    expect(await mayManageProjectPeople(project.id, orgAdmin.id)).toBe(false)
    await expect(createInvite({ role: 'MEMBER', projectIds: [project.id] }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 400 })
  })

  it('an org admin who is a Finance member reaches it as any member does, and manages its people as for an open project', async () => {
    const { project, orgAdminInFinance } = await finance()
    expect(await listedTo(orgAdminInFinance.id)).toContain(project.id)
    expect(await mayManageProjectPeople(project.id, orgAdminInFinance.id)).toBe(true)
    await expect(createInvite({ role: 'MEMBER', projectIds: [project.id] }, as(orgAdminInFinance))).resolves.toMatchObject({ projectIds: [project.id] })
    await expect(joinProject({ projectId: project.id }, as(orgAdminInFinance))).rejects.toMatchObject({ statusCode: 403 })
  })

  it('an org admin outside Finance reads a person\'s place in it only as a count', async () => {
    const { project, lead, orgAdmin, orgAdminInFinance } = await finance()
    const outside = await getOrgPerson({ userId: lead.id }, as(orgAdmin))
    expect(outside.projects.map(p => p.id)).not.toContain(project.id)
    expect(outside.privateProjectCount).toBe(1)
    const inside = await getOrgPerson({ userId: lead.id }, as(orgAdminInFinance))
    expect(inside.projects.find(p => p.id === project.id)).toMatchObject({ accessLevel: 'SPACE' })
  })

  it('the check and its filter form agree for every role', async () => {
    const f = await finance()
    const row = await prisma.project.findUniqueOrThrow({ where: { id: f.project.id }, select: OPEN_TO_SELECT })
    const expected: Array<[{ id: string }, boolean]> = [
      [f.member, true], [f.spaceAdmin, true], [f.orgAdminInFinance, true],
      [f.shopMember, false], [f.guest, false], [f.neither, false], [f.orgAdmin, false],
    ]
    for (const [who, open] of expected) {
      expect(await isOpenTo(row, who.id)).toBe(open)
      expect(await openByFilter(f.project.id, who.id)).toBe(open)
      expect(await isProjectVisibleTo(f.project.id, who.id)).toBe(open)
    }
    expect(isPrivate(row)).toBe(false)
  })

  it('open to the organisation still reaches everyone; private reaches nobody but its members @SC-2311', async () => {
    const f = await finance()
    const open = await createProject({ accessLevel: 'OPEN', spaceId: f.space.id })
    for (const who of [f.shopMember, f.guest, f.neither, f.orgAdmin]) {
      expect(await isOpenTo({ ...open, accessLevel: 'OPEN' }, who.id)).toBe(true)
      expect(await openByFilter(open.id, who.id)).toBe(true)
    }
    for (const who of [f.member, f.spaceAdmin, f.orgAdmin, f.neither]) {
      expect(await openByFilter(f.audit.id, who.id)).toBe(false)
      expect(await listedTo(who.id)).not.toContain(f.audit.id)
    }
    expect(await listedTo(f.guest.id)).toContain(f.audit.id)
  })

  it('a personal project is never open, whatever level it holds @SC-2311', async () => {
    const { space, member } = await finance()
    const dana = await createUserWithRole('MEMBER')
    await joinSpaceAs(space.id, dana.id)
    for (const level of ['OPEN', 'SPACE'] as const) {
      const personal = await createProject({ name: `Mine ${level}`, personalOwnerId: dana.id, accessLevel: level })
      await prisma.project.update({ where: { id: personal.id }, data: { spaceId: space.id } })
      const row = await prisma.project.findUniqueOrThrow({ where: { id: personal.id }, select: OPEN_TO_SELECT })
      expect(await isOpenTo(row, member.id)).toBe(false)
      expect(await openByFilter(personal.id, member.id)).toBe(false)
      expect(isPrivate(row)).toBe(true)
      expect(await listedTo(member.id)).not.toContain(personal.id)
      await expect(joinProject({ projectId: personal.id }, as(member))).rejects.toMatchObject({ statusCode: 404 })
    }
  })

  it('the access update accepts SPACE from a project admin, and still refuses a personal project and anyone else', async () => {
    const { space, lead, member, orgAdmin } = await finance()
    const project = await createProject({ name: 'Budget', accessLevel: 'PRIVATE', spaceId: space.id })
    await prisma.projectMember.create({ data: { projectId: project.id, userId: lead.id, role: 'ADMIN' } })

    await expect(setProjectAccessLevel({ projectId: project.id, accessLevel: 'SPACE' }, as(lead))).resolves.toMatchObject({ accessLevel: 'SPACE' })
    expect((await prisma.project.findUniqueOrThrow({ where: { id: project.id } })).accessLevel).toBe('SPACE')
    expect(await listedTo(member.id)).toContain(project.id)

    for (const who of [member, orgAdmin]) {
      await expect(setProjectAccessLevel({ projectId: project.id, accessLevel: 'OPEN' }, as(who))).rejects.toMatchObject({ statusCode: 403 })
    }
    await expect(setProjectAccessLevel({ projectId: project.id, accessLevel: 'EVERYONE' as never }, as(lead))).rejects.toMatchObject({ statusCode: 400 })

    const personal = await createProject({ name: 'Mine', personalOwnerId: lead.id, accessLevel: 'PRIVATE' })
    await prisma.projectMember.create({ data: { projectId: personal.id, userId: lead.id, role: 'ADMIN' } })
    await expect(setProjectAccessLevel({ projectId: personal.id, accessLevel: 'SPACE' }, as(lead))).rejects.toMatchObject({ statusCode: 400 })
    expect((await prisma.project.findUniqueOrThrow({ where: { id: personal.id } })).accessLevel).toBe('PRIVATE')
  })

  it('the people queries give the level as the calling client reads it (S28) @SR11', async () => {
    const { project, lead } = await finance()
    const ask = async () => [
      (await getProjectMemberList({ projectId: project.id }, as(lead))).project.accessLevel,
      (await getProjectPeople({ projectId: project.id }, as(lead))).project.accessLevel,
    ]
    expect(await ask()).toEqual(['SPACE', 'SPACE'])
    expect(await withStatedClientVersion('1.9', ask)).toEqual(['PRIVATE', 'PRIVATE'])
  })
})
