/**
 * SR9 (spaces spec S26a): every way a project is made lands it in a space, against the real test DB with the site's
 * calls replaced. The New project action in the team space chosen, refusing one that is missing or a person's own;
 * a personal project and Personal in the person's own space, made in the same step when missing (S5); a system
 * project in General; setup making General with the first admin as its admin; an invitation's person in their own
 * space and in General as a member, whatever their organisation role (S9, S26); the boot repair.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { SITE_PROTOCOL_VERSION } from '@agenthix/core'
import { prisma } from '../../test/db'
import { createTeamSpace, createUser, createUserWithRole, ensureExecutionSite, joinSpaceAs } from '../../test/factories'

const files = vi.hoisted(() => ({ seedFilesOnSite: vi.fn(), ensureDirOnSite: vi.fn() }))
vi.mock('../../storage/locationFileStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../storage/locationFileStore')>()),
  ...files,
}))
const channel = vi.hoisted(() => ({ isOnline: vi.fn(), request: vi.fn() }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: channel }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('wasp/auth/password', () => ({ hashPassword: vi.fn(async (pw: string) => `hashed:${pw}`) }))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import { createProject } from '../../projects/actions'
import { createProject as createProjectRecord } from '../../projects/projectService'
import { createPersonalProject } from '../../projects/personalProjectActions'
import { ensurePersonalProject, ensurePersonalProjectsForEveryone, PERSONAL_PROJECT_NAME } from '../../projects/personalProject'
import { createProjectOp } from '../../server/controlplane/agentOps'
import { issueFirstAdminLink } from '../../auth/firstAdmin'
import { createInvite } from '../../auth/actions'
import { acceptInviteToken } from '../../auth/inviteAccept'
import { resetRateLimiter } from '../../auth/inviteService'
import { GENERAL_SPACE_KEY, ensureGeneralSpace } from '../defaultSpaces'

const as = (user: { id: string } | undefined) =>
  ({ user, entities: { Project: prisma.project, Invite: prisma.invite, UserSettings: prisma.userSettings } }) as any

const spaceOf = async (projectId: string) =>
  (await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { space: { select: { id: true, kind: true, key: true, personOwnerId: true } } } })).space

const userIdOf = async (username: string) =>
  (await prisma.authIdentity.findUniqueOrThrow({
    where: { providerName_providerUserId: { providerName: 'username', providerUserId: username } },
    select: { auth: { select: { userId: true } } },
  })).auth.userId!

beforeEach(async () => {
  files.seedFilesOnSite.mockReset().mockResolvedValue({ written: [], skipped: [] })
  files.ensureDirOnSite.mockReset().mockResolvedValue({ created: true })
  channel.isOnline.mockReset().mockReturnValue(false)
  await ensureExecutionSite({ siteId: 's1', protocolVersion: SITE_PROTOCOL_VERSION })
  vi.stubEnv('WASP_WEB_CLIENT_URL', 'https://hq.example.com/')
  await resetRateLimiter()
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => vi.unstubAllEnvs())

describe('the New project action (SR9) @SC-2309', () => {
  it('makes the project in the team space chosen', async () => {
    const admin = await createUserWithRole('ADMIN')
    const finance = await createTeamSpace({ name: 'Finance' })
    await joinSpaceAs(finance.id, admin.id, 'ADMIN')
    const made = await createProject({ name: 'Audit', siteId: 's1', spaceId: finance.id }, as(admin))
    expect(await spaceOf(made.id)).toMatchObject({ id: finance.id, kind: 'TEAM' })
  })

  it('refuses no space, a space that does not exist and a person space alike, and makes nothing', async () => {
    const admin = await createUserWithRole('ADMIN')
    const other = await createUser()
    await ensurePersonalProject(other.id)
    const theirs = await prisma.space.findUniqueOrThrow({ where: { personOwnerId: other.id } })
    const before = await prisma.project.count()

    await expect(createProject({ name: 'A', siteId: 's1' } as any, as(admin))).rejects.toMatchObject({ statusCode: 400 })
    await expect(createProject({ name: 'B', siteId: 's1', spaceId: '' }, as(admin))).rejects.toMatchObject({ statusCode: 400 })
    const missing = createProject({ name: 'C', siteId: 's1', spaceId: 'no-such-space' }, as(admin))
    const personal = createProject({ name: 'D', siteId: 's1', spaceId: theirs.id }, as(admin))
    await expect(missing).rejects.toMatchObject({ statusCode: 400 })
    await expect(personal).rejects.toMatchObject({ statusCode: 400 })
    const [a, b] = await Promise.allSettled([missing, personal])
    expect((a as PromiseRejectedResult).reason.message).toBe((b as PromiseRejectedResult).reason.message)
    expect(await prisma.project.count()).toBe(before)
  })
})

describe("a person's own projects (SR9, S5) @SC-2297 @SC-2309", () => {
  it("makes a personal project in its owner's space, making the space when it is missing", async () => {
    const person = await createUserWithRole('MEMBER')
    expect(await prisma.space.count({ where: { personOwnerId: person.id } })).toBe(0)
    const made = await createPersonalProject({ name: 'Tax return 2026' }, as(person))
    expect(await spaceOf(made.id)).toMatchObject({ kind: 'PERSON', personOwnerId: person.id })
  })

  it("makes Personal, named so, in the person's own space, and puts their later projects in the same one @SC-477", async () => {
    const person = await createUserWithRole('MEMBER')
    const own = await ensurePersonalProject(person.id)
    expect(own.name).toBe(PERSONAL_PROJECT_NAME)
    expect(PERSONAL_PROJECT_NAME).toBe('Personal')
    const side = await createPersonalProject({ name: 'Side' }, as(person))
    const space = await spaceOf(own.id)
    expect(space).toMatchObject({ kind: 'PERSON', personOwnerId: person.id })
    expect((await spaceOf(side.id)).id).toBe(space.id)
    expect(await prisma.space.count({ where: { personOwnerId: person.id } })).toBe(1)
  })

  it('never puts a personal project anywhere but its owner\'s space, whatever is asked', async () => {
    const person = await createUser()
    const site = await ensureExecutionSite()
    const finance = await createTeamSpace()
    await expect(createProjectRecord({ name: 'X', executionSiteId: site.id, personalOwnerId: person.id, space: { id: finance.id } }))
      .rejects.toThrow()
    expect(await prisma.project.count({ where: { spaceId: finance.id } })).toBe(0)
  })

  it('the boot repair makes the space and Personal for each account missing them, deactivated included, never an erased one', async () => {
    const active = await createUser()
    const deactivated = await createUser({ deactivatedAt: new Date() })
    const erased = await createUser({ erasedAt: new Date() })
    await ensurePersonalProjectsForEveryone()
    for (const person of [active, deactivated]) {
      const own = await prisma.project.findFirstOrThrow({ where: { personalOwnerId: person.id, personalSpace: true } })
      expect(await spaceOf(own.id)).toMatchObject({ kind: 'PERSON', personOwnerId: person.id })
    }
    expect(await prisma.space.count({ where: { personOwnerId: erased.id } })).toBe(0)
    expect(await prisma.project.count({ where: { personalOwnerId: erased.id } })).toBe(0)
  })
})

describe('a system project (SR9) @SC-2309', () => {
  it("an agent's create_project puts it in General", async () => {
    const admin = await createUserWithRole('ADMIN')
    const connection = { kind: 'connection', connection: { connectionId: 'c1', userId: admin.id, role: 'ADMIN', groups: new Set(), projectIds: null } } as any
    const { projectId } = await createProjectOp(connection, { name: 'Made by an agent' })
    expect(await spaceOf(projectId)).toMatchObject({ key: GENERAL_SPACE_KEY, kind: 'TEAM' })
  })

  it('a workforce template\'s project, made with no one choosing, goes in General, made with the org admins as its admins when missing', async () => {
    const admin = await createUserWithRole('ADMIN')
    const member = await createUserWithRole('MEMBER')
    const site = await ensureExecutionSite()
    const made = await createProjectRecord({ name: 'Template project', executionSiteId: site.id, createdByUserId: admin.id, space: 'general' })
    const general = await spaceOf(made.id)
    expect(general).toMatchObject({ key: GENERAL_SPACE_KEY, kind: 'TEAM' })
    const people = await prisma.spaceMember.findMany({ where: { spaceId: general.id }, select: { userId: true, role: true }, orderBy: { role: 'asc' } })
    expect(people).toEqual(expect.arrayContaining([{ userId: admin.id, role: 'ADMIN' }, { userId: member.id, role: 'MEMBER' }]))
    expect(await ensureGeneralSpace()).toBe(general.id)
  })
})

describe('setup and invitations (SR9, S26) @SC-2309', () => {
  it("setup makes General with the first admin as its admin, and the first admin's own space with Personal in it", async () => {
    const link = (await issueFirstAdminLink())!.link
    const token = decodeURIComponent(link.split('/invite/')[1]!)
    await expect(acceptInviteToken({ token, name: 'Avery Chen', username: 'avery', password: 'password123' })).resolves.toMatchObject({ success: true })
    const avery = await userIdOf('avery')

    const general = await prisma.space.findUniqueOrThrow({ where: { key: GENERAL_SPACE_KEY }, include: { members: true } })
    expect(general.kind).toBe('TEAM')
    expect(general.members.map(m => [m.userId, m.role])).toEqual([[avery, 'ADMIN']])
    const own = await prisma.project.findFirstOrThrow({ where: { personalOwnerId: avery, personalSpace: true } })
    expect(own.name).toBe('Personal')
    expect(await spaceOf(own.id)).toMatchObject({ kind: 'PERSON', personOwnerId: avery })
    expect(await prisma.project.count({ where: { personalOwnerId: null } })).toBe(0)
  })

  it('an invited person gets their own space and joins General as a member, an invited admin too', async () => {
    const admin = await createUserWithRole('ADMIN')
    const general = await ensureGeneralSpace()
    for (const [role, username] of [['MEMBER', 'sam'], ['ADMIN', 'robin']] as const) {
      const { token } = await createInvite({ role }, as(admin))
      await expect(acceptInviteToken({ token, name: username, username, password: 'password123' })).resolves.toMatchObject({ success: true })
      const id = await userIdOf(username)
      expect(await prisma.spaceMember.findUnique({ where: { spaceId_userId: { spaceId: general, userId: id } } })).toMatchObject({ role: 'MEMBER' })
      expect(await prisma.space.count({ where: { personOwnerId: id, kind: 'PERSON' } })).toBe(1)
      // No project member row is added by joining General: a space role counts in no project (S6).
      expect(await prisma.projectMember.count({ where: { userId: id, project: { personalOwnerId: null } } })).toBe(0)
    }
  })

  it('an invited person joins no General when there is none', async () => {
    const admin = await createUserWithRole('ADMIN')
    const { token } = await createInvite({ role: 'MEMBER' }, as(admin))
    await acceptInviteToken({ token, name: 'Kai', username: 'kai', password: 'password123' })
    expect(await prisma.space.count({ where: { key: GENERAL_SPACE_KEY } })).toBe(0)
    expect(await prisma.spaceMember.count()).toBe(0)
  })
})
