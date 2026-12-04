/**
 * A space role grants nothing in a project (spaces spec S6, R2; SR1's space-role half), against the real test DB.
 * Finance's admin and a Finance member, both made so through the spaces' own operations, are not in 2027 audit, a
 * private Finance project: every read and act on it is refused to them, and it is absent from their project list.
 * The project's facts and the take-over stay an org admin's (S9b, S9c), so neither of them reaches those either.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUserWithRole, ensureExecutionSite } from '../../test/factories'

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

import { createSpace } from '../spaceActions'
import { addSpaceMember } from '../spacePeople'
import { isSpaceMember } from '../spaceMembership'
import { takeOverProject } from '../../projects/takeOver'
import { getOrgAdminProjectFacts, getProjectFacts } from '../../projects/orgAdminFacts'
import { addProjectMember, joinProject, setProjectAccessLevel } from '../../projects/memberActions'
import { listPeopleForProject } from '../../projects/memberQueries'
import { getProjectMemberList } from '../../projects/memberListQuery'
import { getProjectPreview, getProjectPanelRows } from '../../projects/projectPreview'
import { requireProjectVisible } from '../../projects/resourceEntitlement'
import {
  entitledProjectsFilter, isProjectMember, projectRole, projectStanding, requireMayWorkInProject, requireProjectAdmin, visibleProjectsFilter,
} from '../../projects/membership'
import { getProject, getProjects } from '../../projects/queries'
import { updateProject } from '../../projects/actions'

const as = (user: { id: string } | null) => ({ user, entities: { Project: prisma.project } }) as any

beforeEach(async () => {
  channel.isOnline.mockReset().mockReturnValue(false)
  await ensureExecutionSite()
})

/** Finance, made by an org admin with Sam as its admin; Mo added as a member by Sam; 2027 audit, private, without them. */
async function finance() {
  const [orgAdmin, sam, mo, auditor] = await Promise.all([
    createUserWithRole('ADMIN'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
  ])
  const space = await createSpace({ name: 'Finance', key: 'finance', adminIds: [sam.id] }, as(orgAdmin))
  await addSpaceMember({ spaceId: space.id, userId: mo.id, role: 'MEMBER' }, as(sam))
  const audit = await createProject({ name: '2027 audit', accessLevel: 'PRIVATE', spaceId: space.id, description: 'Secret plans' })
  await prisma.projectMember.create({ data: { projectId: audit.id, userId: auditor.id, role: 'ADMIN' } })
  return { space, orgAdmin, sam, mo, audit }
}

/** Every gate a read or act inside the project passes through, from this person (as takeOver's SR13 test asks). */
async function everyReadAndActRefused(projectId: string, key: string, userId: string) {
  const ctx = as({ id: userId })
  await expect(requireProjectVisible(projectId, userId)).rejects.toMatchObject({ statusCode: 404 })
  await expect(requireMayWorkInProject(projectId, userId, 'Writing a task')).rejects.toMatchObject({ statusCode: 403 })
  await expect(requireProjectAdmin(projectId, userId, 'Renaming')).rejects.toMatchObject({ statusCode: 403 })
  await expect(getProject({ projectId }, ctx)).rejects.toMatchObject({ statusCode: 404 })
  await expect(updateProject({ projectId, name: 'Renamed' }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(getProjectPreview({ projectId }, ctx)).rejects.toMatchObject({ statusCode: 404 })
  await expect(getProjectPanelRows({ projectId }, ctx)).rejects.toMatchObject({ statusCode: 404 })
  await expect(getProjectMemberList({ projectId }, ctx)).rejects.toMatchObject({ statusCode: 404 })
  await expect(listPeopleForProject({ projectId }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(joinProject({ projectId }, ctx)).rejects.toBeDefined()
  await expect(addProjectMember({ projectId, userId, role: 'ADMIN' }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(setProjectAccessLevel({ projectId, accessLevel: 'OPEN' }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(takeOverProject({ projectId }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(getProjectFacts({ key }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(getOrgAdminProjectFacts(undefined, ctx)).rejects.toMatchObject({ statusCode: 403 })
  expect(await isProjectMember(projectId, userId)).toBe(false)
  expect(await projectRole(projectId, userId)).toBeNull()
  expect(await projectStanding(projectId, userId)).toBe('none')
  expect(await prisma.project.count({ where: { id: projectId, ...entitledProjectsFilter(userId) } })).toBe(0)
  expect(await prisma.project.count({ where: { id: projectId, ...visibleProjectsFilter(userId) } })).toBe(0)
  expect((await getProjects(undefined, ctx)).map(p => p.id)).not.toContain(projectId)
}

describe('a space role grants nothing in a project (S6) @SR1 @SC-2300', () => {
  it("Finance's admin, not in 2027 audit: every read and act on it refused, and it is in none of their lists", async () => {
    const { space, sam, audit } = await finance()
    expect(await isSpaceMember(space.id, sam.id)).toBe(true)
    await everyReadAndActRefused(audit.id, audit.key, sam.id)
    expect((await prisma.project.findUniqueOrThrow({ where: { id: audit.id } })).name).toBe('2027 audit')
  })

  it('a Finance member, not in 2027 audit: the same', async () => {
    const { space, mo, audit } = await finance()
    expect(await isSpaceMember(space.id, mo.id)).toBe(true)
    await everyReadAndActRefused(audit.id, audit.key, mo.id)
  })

  it("becoming Finance's admin adds no project member row anywhere", async () => {
    const { space, sam, mo, audit } = await finance()
    const before = await prisma.projectMember.count()
    await addSpaceMember({ spaceId: space.id, userId: (await createUserWithRole('MEMBER')).id, role: 'ADMIN' }, as(sam))
    expect(await prisma.projectMember.count()).toBe(before)
    expect(await prisma.projectMember.count({ where: { projectId: audit.id, userId: { in: [sam.id, mo.id] } } })).toBe(0)
  })
})
