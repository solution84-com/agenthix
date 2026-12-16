/**
 * A connection makes a project with the key it chooses, in the space it names by key or id, and learns the spaces'
 * keys and ids from list_spaces, which lists the team spaces, each with whether the caller may make projects there.
 * create_space makes a team space as hq's own action does: an organisation admin only, by the same key rules.
 * list_projects names each project's team space by its key, id and name, and no person's own space.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SITE_PROTOCOL_VERSION } from '@agenthix/core'
import { prisma } from '../../../test/db'
import { createTeamSpace, createUserWithRole, ensureExecutionSite, joinSpaceAs } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../sites/channel', () => ({ siteChannelRegistry: { isOnline: () => false, request: vi.fn() } }))

import { createProjectOp, listProjectsOp } from '../agentOps'
import { createSpaceOp, listSpacesOp } from '../spaceOps'
import { connectionCaller } from '../../../shared/testing/connectionCaller'

let admin: { id: string }
let finance: { id: string; key: string }
const as = (userId: string) => connectionCaller({ userId, role: 'MEMBER' })

beforeEach(async () => {
  await ensureExecutionSite({ siteId: 's1', protocolVersion: SITE_PROTOCOL_VERSION })
  admin = await createUserWithRole('MEMBER')
  finance = await createTeamSpace({ name: 'Finance', key: 'finance' })
  await joinSpaceAs(finance.id, admin.id, 'ADMIN')
})

const projectOf = (id: string) => prisma.project.findUniqueOrThrow({ where: { id }, select: { key: true, spaceId: true } })

describe('create_project with a key, in a space named by key or id @SC-2520', () => {
  it('makes the project with the key chosen, in the space named by its key', async () => {
    const { projectId } = await createProjectOp(as(admin.id), { name: 'Payroll', key: 'pay', spaceId: 'finance' })
    expect(await projectOf(projectId)).toEqual({ key: 'PAY', spaceId: finance.id })
  })

  it('takes the space by its id as before', async () => {
    const { projectId } = await createProjectOp(as(admin.id), { name: 'Audit', spaceId: finance.id })
    expect((await projectOf(projectId)).spaceId).toBe(finance.id)
  })

  it('refuses a key taken or not of the rule, and a space that does not exist, making nothing', async () => {
    await createProjectOp(as(admin.id), { name: 'Payroll', key: 'PAY', spaceId: 'finance' })
    const before = await prisma.project.count()
    await expect(createProjectOp(as(admin.id), { name: 'Pay again', key: 'PAY', spaceId: 'finance' })).rejects.toMatchObject({ code: 'conflict', message: expect.stringMatching(/already in use/) })
    await expect(createProjectOp(as(admin.id), { name: 'Bad', key: 'P4Y!', spaceId: 'finance' })).rejects.toMatchObject({ code: 'invalid', message: expect.stringMatching(/2–6 uppercase letters/) })
    await expect(createProjectOp(as(admin.id), { name: 'Nowhere', spaceId: 'no-such-space' })).rejects.toMatchObject({ code: 'invalid', message: expect.stringMatching(/does not exist/) })
    expect(await prisma.project.count()).toBe(before)
  })
})

describe('list_projects names each project\'s space @SC-2520', () => {
  it("gives a team space's key, id and name, and none for a project in a person's own space", async () => {
    const { projectId } = await createProjectOp(as(admin.id), { name: 'Payroll', key: 'PAY', spaceId: 'finance' })
    const { projectId: ownId } = await createProjectOp(as(admin.id), { name: 'Notes', key: 'NOTE', spaceId: 'finance' })
    const own = await prisma.space.create({ data: { name: 'Someone', key: 'person-x', kind: 'PERSON', personOwnerId: admin.id } })
    await prisma.project.update({ where: { id: ownId }, data: { spaceId: own.id } })
    const { projects } = await listProjectsOp(as(admin.id), {})
    expect(projects.find(p => p.projectId === projectId)?.space).toEqual({ spaceId: finance.id, key: 'finance', name: 'Finance' })
    expect(projects.find(p => p.projectId === ownId)?.space).toBeNull()
  })
})

describe('list_spaces @SC-2520', () => {
  it("lists the team spaces by key and id, says where the caller may make projects, and never a person's own space", async () => {
    const other = await createTeamSpace({ name: 'Ops', key: 'ops' })
    await prisma.space.create({ data: { name: 'Someone', key: 'person-x', kind: 'PERSON', personOwnerId: admin.id } })
    const { spaces } = await listSpacesOp(as(admin.id), {})
    expect(spaces).toEqual(expect.arrayContaining([
      { spaceId: finance.id, key: 'finance', name: 'Finance', yourRole: 'ADMIN', mayCreateProjects: true },
      { spaceId: other.id, key: 'ops', name: 'Ops', yourRole: null, mayCreateProjects: false },
    ]))
    expect(spaces.some(s => s.key === 'person-x')).toBe(false)
  })
})

describe('create_space @SC-2520', () => {
  it("lets an organisation admin make a team space, its admins those named or else the person the call is for, and list_spaces lists it", async () => {
    const orgAdmin = await createUserWithRole('ADMIN')
    const named = await createUserWithRole('MEMBER')
    const made = await createSpaceOp(connectionCaller({ userId: orgAdmin.id, role: 'ADMIN' }), { name: 'Legal', key: 'legal', adminIds: [named.id] })
    expect(made).toMatchObject({ success: true, spaceId: expect.any(String), key: 'legal' })
    expect(await prisma.spaceMember.findMany({ where: { spaceId: made.spaceId }, select: { userId: true, role: true } })).toEqual([{ userId: named.id, role: 'ADMIN' }])
    const own = await createSpaceOp(connectionCaller({ userId: orgAdmin.id, role: 'ADMIN' }), { name: 'Sales', key: 'sales' })
    expect(await prisma.spaceMember.findMany({ where: { spaceId: own.spaceId }, select: { userId: true, role: true } })).toEqual([{ userId: orgAdmin.id, role: 'ADMIN' }])
    const { spaces } = await listSpacesOp(connectionCaller({ userId: orgAdmin.id, role: 'ADMIN' }), {})
    expect(spaces).toEqual(expect.arrayContaining([expect.objectContaining({ spaceId: own.spaceId, key: 'sales', yourRole: 'ADMIN', mayCreateProjects: true })]))
  })

  it('refuses someone who is not an organisation admin, a space admin included, making nothing', async () => {
    const before = await prisma.space.count()
    await expect(createSpaceOp(as(admin.id), { name: 'Mine', key: 'mine' })).rejects.toMatchObject({ code: 'forbidden' })
    expect(await prisma.space.count()).toBe(before)
  })

  it('refuses a key taken or malformed, making nothing', async () => {
    const orgAdmin = await createUserWithRole('ADMIN')
    const before = await prisma.space.count()
    await expect(createSpaceOp(connectionCaller({ userId: orgAdmin.id, role: 'ADMIN' }), { name: 'Finance again', key: 'finance' })).rejects.toMatchObject({ code: 'conflict' })
    await expect(createSpaceOp(connectionCaller({ userId: orgAdmin.id, role: 'ADMIN' }), { name: 'Bad', key: 'Not a key!' })).rejects.toMatchObject({ code: 'invalid' })
    expect(await prisma.space.count()).toBe(before)
  })
})
