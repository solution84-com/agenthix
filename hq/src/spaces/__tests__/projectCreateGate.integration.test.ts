/**
 * Only a team space's admins create its projects (spaces spec S7, S9; SR7's create half), against the real test DB
 * with the site's calls replaced. A space member, a guest in one of its projects, someone in nothing there and an org
 * admin who is not its admin are refused, with who to ask; its admin creates one and becomes its first admin and only
 * member. A new project with no site picked starts on the space's default site. A personal project stays its person's.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SITE_PROTOCOL_VERSION } from '@agenthix/core'
import { prisma } from '../../test/db'
import { createProject as seedProject, createTeamSpace, createUserWithRole, ensureExecutionSite, joinProjectAs, joinSpaceAs } from '../../test/factories'

const files = vi.hoisted(() => ({ seedFilesOnSite: vi.fn(), ensureDirOnSite: vi.fn() }))
vi.mock('../../storage/locationFileStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../storage/locationFileStore')>()),
  ...files,
}))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))

import { createProject } from '../../projects/actions'
import { createPersonalProject } from '../../projects/personalProjectActions'
import { ensurePersonSpace } from '../defaultSpaces'

const as = (user: { id: string } | undefined) =>
  ({ user, entities: { Project: prisma.project, UserSettings: prisma.userSettings } }) as any

beforeEach(async () => {
  files.seedFilesOnSite.mockReset().mockResolvedValue({ written: [], skipped: [] })
  files.ensureDirOnSite.mockReset().mockResolvedValue({ created: true })
  await ensureExecutionSite({ siteId: 's1', protocolVersion: SITE_PROTOCOL_VERSION })
})

async function finance() {
  const [orgAdmin, sam, priya, member, guest, neither] = await Promise.all([
    createUserWithRole('ADMIN'), createUserWithRole('MEMBER', { displayName: 'Sam' }), createUserWithRole('MEMBER', { displayName: 'Priya' }),
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
  ])
  const space = await createTeamSpace({ name: 'Finance', key: `finance-${Math.random().toString(36).slice(2, 8)}` })
  await joinSpaceAs(space.id, sam.id, 'ADMIN')
  await joinSpaceAs(space.id, priya.id, 'ADMIN')
  await joinSpaceAs(space.id, member.id, 'MEMBER')
  const launch = await seedProject({ name: 'Launch costing', accessLevel: 'PRIVATE', spaceId: space.id })
  await joinProjectAs(launch.id, guest.id, 'ADMIN')
  return { space, orgAdmin, sam, priya, member, guest, neither }
}

describe('creating a project in a team space (S7) @SR7 @SC-2307', () => {
  it("its admin creates one in it, and becomes the project's first admin and only member", async () => {
    const { space, sam } = await finance()
    const made = await createProject({ spaceId: space.id, name: 'Finance operations', siteId: 's1' }, as(sam))
    expect((await prisma.project.findUniqueOrThrow({ where: { id: made.id } })).spaceId).toBe(space.id)
    expect(await prisma.projectMember.findMany({ where: { projectId: made.id }, select: { userId: true, role: true } }))
      .toEqual([{ userId: sam.id, role: 'ADMIN' }])
  })

  it("a member, a guest in one of its projects, someone in nothing there and an org admin who isn't its admin are refused, told whom to ask", async () => {
    const { space, orgAdmin, member, guest, neither } = await finance()
    const before = await prisma.project.count()
    for (const who of [member, guest, neither, orgAdmin]) {
      await expect(createProject({ spaceId: space.id, name: 'Audit', siteId: 's1' }, as(who)))
        .rejects.toMatchObject({ statusCode: 403, message: "Only Finance's admins create its projects. Ask Sam or Priya. Nothing was changed." })
    }
    expect(await prisma.project.count()).toBe(before)
    expect(files.seedFilesOnSite).not.toHaveBeenCalled()
  })

  it('an org admin creates there once appointed its admin, like anyone else (S9)', async () => {
    const { space, orgAdmin } = await finance()
    await joinSpaceAs(space.id, orgAdmin.id, 'ADMIN')
    await expect(createProject({ spaceId: space.id, name: 'Audit', siteId: 's1' }, as(orgAdmin))).resolves.toMatchObject({ name: 'Audit' })
  })

  it('a space with no admin tells the person to ask an organisation admin', async () => {
    const { space, sam, priya, member } = await finance()
    await prisma.user.updateMany({ where: { id: { in: [sam.id, priya.id] } }, data: { deactivatedAt: new Date() } })
    await expect(createProject({ spaceId: space.id, name: 'Audit', siteId: 's1' }, as(member)))
      .rejects.toMatchObject({ statusCode: 403, message: expect.stringMatching(/Ask an organisation admin\./) })
  })

  it("is refused alike for a space that doesn't exist and someone's person space, even to its person", async () => {
    const { sam } = await finance()
    const samsOwn = await ensurePersonSpace(sam.id)
    for (const spaceId of ['no-such-space', samsOwn]) {
      await expect(createProject({ spaceId, name: 'X', siteId: 's1' }, as(sam)))
        .rejects.toMatchObject({ statusCode: 400, message: 'That space does not exist. Choose a space for the project. Nothing was changed.' })
    }
    expect(await prisma.project.count({ where: { spaceId: samsOwn } })).toBe(0)
  })

  it("starts on the space's default site when none is picked, and on the one picked otherwise", async () => {
    const { space, sam } = await finance()
    const own = await prisma.executionSite.create({
      data: { siteId: 'finance-site', label: 'Finance site', status: 'ONLINE', isDefault: false, credentialHash: 'f'.repeat(64), protocolVersion: SITE_PROTOCOL_VERSION },
    })
    await prisma.space.update({ where: { id: space.id }, data: { defaultSiteId: own.id } })
    const onDefault = await createProject({ spaceId: space.id, name: 'Ledgers' }, as(sam))
    expect((await prisma.project.findUniqueOrThrow({ where: { id: onDefault.id } })).executionSiteId).toBe(own.id)
    const picked = await createProject({ spaceId: space.id, name: 'Payroll', siteId: 's1' }, as(sam))
    expect((await prisma.project.findUniqueOrThrow({ where: { id: picked.id } })).executionSiteId).not.toBe(own.id)
  })
})

describe('a personal project stays its person\'s own (S7) @SC-2307 @SC-2309', () => {
  it('a member in no space at all makes one in their own space', async () => {
    const dana = await createUserWithRole('MEMBER')
    const made = await createPersonalProject({ name: 'Conference talk' } as any, as(dana))
    expect((await prisma.project.findUniqueOrThrow({ where: { id: made.id } })).spaceId).toBe(await ensurePersonSpace(dana.id))
  })
})
