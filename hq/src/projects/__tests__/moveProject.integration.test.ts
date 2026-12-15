/**
 * Moving a project between team spaces (spaces spec S20–S24, S18; SR7's move half, SR2 for the preview and the
 * notice), against the real test DB. Moving is an org admin's act and nobody else's, a space admin of both spaces
 * included. It needs no take-over and changes only the project's space: its members, key, access level and work stay,
 * and the org admin still reads none of it. It is recorded and its admins are told; nobody else is. A project open to
 * the space leaves the old space's lists and join and reaches the new one's. A personal project never moves, nothing
 * moves into a person space, and a closed project moves.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createUser, createUserWithRole, createProject, createTeamSpace, ensureExecutionSite, joinSpaceAs } from '../../test/factories'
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

import { moveProject, MOVED_NOTIFICATION_TITLE } from '../moveProject'
import { getProjectMovePreview } from '../moveProjectPreview'
import { PROJECT_MOVED_TYPE } from '../../notifications/notificationKinds'
import { ensurePersonSpace } from '../../spaces/defaultSpaces'
import { getSpace } from '../../spaces/spaceViewQueries'
import { getProjects, getTasks } from '../queries'
import { getProjectCards } from '../projectCardQueries'
import { getProjectPreview } from '../projectPreview'
import { joinProject } from '../memberActions'
import { getProjectMemberList } from '../memberListQuery'
import { requireProjectVisible } from '../resourceEntitlement'
import { projectRole, requireMayWorkInProject, requireProjectAdmin } from '../membership'

const as = (user: { id: string } | null) => ({ user, entities: { Project: prisma.project } }) as any

beforeEach(async () => {
  channel.isOnline.mockReset().mockReturnValue(false)
  await ensureExecutionSite()
})

const tag = () => Math.random().toString(36).slice(2, 8)

/**
 * Finance and Shop. In Finance: 2027 audit (private, its admin and a member) and Launch costing (open to the space,
 * its lead; Finance's member Mo joined it before the move). Around them: an org admin in nothing, an admin of both
 * spaces, Finance's and Shop's members, a guest in one Finance project only, and someone in nothing.
 */
async function world() {
  const [finance, shop] = await Promise.all([
    createTeamSpace({ name: 'Finance', key: `finance-${tag()}` }),
    createTeamSpace({ name: 'Shop', key: `shop-${tag()}` }),
  ])
  const [orgAdmin, bothAdmin, auditAdmin, auditMember, lead, financeMember, mo, shopMember, guest, neither] = await Promise.all([
    createUserWithRole('ADMIN'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
  ])
  await Promise.all([
    joinSpaceAs(finance.id, bothAdmin.id, 'ADMIN'), joinSpaceAs(shop.id, bothAdmin.id, 'ADMIN'),
    joinSpaceAs(finance.id, financeMember.id), joinSpaceAs(finance.id, mo.id), joinSpaceAs(finance.id, lead.id),
    joinSpaceAs(shop.id, shopMember.id),
  ])
  const audit = await createProject({ name: '2027 audit', accessLevel: 'PRIVATE', spaceId: finance.id, description: 'Secret plans' })
  const launch = await createProject({ name: 'Launch costing', accessLevel: 'SPACE', spaceId: finance.id })
  const other = await createProject({ name: 'Ledger tidy', accessLevel: 'PRIVATE', spaceId: finance.id })
  await prisma.projectMember.createMany({ data: [
    { projectId: audit.id, userId: auditAdmin.id, role: 'ADMIN' },
    { projectId: audit.id, userId: auditMember.id, role: 'MEMBER' },
    { projectId: launch.id, userId: lead.id, role: 'ADMIN' },
    { projectId: launch.id, userId: mo.id, role: 'MEMBER' },
    { projectId: other.id, userId: guest.id, role: 'MEMBER' },
  ] })
  return { finance, shop, audit, launch, orgAdmin, bothAdmin, auditAdmin, auditMember, lead, financeMember, mo, shopMember, guest, neither }
}

const listedTo = async (userId: string) => (await getProjects(undefined, as({ id: userId }))).map(p => p.id)
const cardsOf = async (userId: string) => JSON.stringify(await getProjectCards(undefined, as({ id: userId })))
const spaceProjects = async (key: string, userId: string) => (await getSpace({ key }, as({ id: userId }))).projects.map(p => p.id)

describe('only an org admin moves a project (S20) @SR7 @SC-2317', () => {
  it('is refused, previewed or done, for a space admin of both spaces, a member, a guest, someone in nothing and the project\'s own admin', async () => {
    const { audit, shop, bothAdmin, financeMember, guest, neither, auditAdmin, auditMember } = await world()
    for (const who of [bothAdmin, financeMember, guest, neither, auditAdmin, auditMember]) {
      for (const call of [moveProject, getProjectMovePreview] as const) {
        const err = await Promise.resolve(call({ projectId: audit.id, toSpaceId: shop.id }, as(who))).catch((e: unknown) => e)
        expect(err).toMatchObject({ statusCode: 403 })
        // SR2: the refusal never names the project, whether or not the caller can see it.
        expect(JSON.stringify(err) + String((err as Error).message)).not.toMatch(/2027 audit|Secret/)
      }
    }
    await expect(moveProject({ projectId: audit.id, toSpaceId: shop.id }, as(null))).rejects.toMatchObject({ statusCode: 401 })
    expect((await prisma.project.findUniqueOrThrow({ where: { id: audit.id } })).spaceId).not.toBe(shop.id)
    expect(await prisma.projectChange.count({ where: { projectId: audit.id } })).toBe(0)
    expect(await prisma.notification.count({ where: { type: PROJECT_MOVED_TYPE } })).toBe(0)
  })

  it('an org admin moves a private project they are not in, without a take-over, and still reads none of its work', async () => {
    const { audit, finance, shop, orgAdmin, auditAdmin, auditMember } = await world()
    const before = await prisma.project.findUniqueOrThrow({ where: { id: audit.id } })
    await makeTask(audit.id, { title: 'Review the ledger' })

    await expect(moveProject({ projectId: audit.id, toSpaceId: shop.id }, as(orgAdmin)))
      .resolves.toEqual({ ok: true, key: audit.key, from: { id: finance.id, name: 'Finance' }, to: { id: shop.id, name: 'Shop' } })

    const after = await prisma.project.findUniqueOrThrow({ where: { id: audit.id } })
    expect(after.spaceId).toBe(shop.id)
    // S23: only the space changed.
    const { spaceId: _a, updatedAt: _b, ...keptBefore } = before
    const { spaceId: _c, updatedAt: _d, ...keptAfter } = after
    expect(keptAfter).toEqual(keptBefore)
    const members = await prisma.projectMember.findMany({ where: { projectId: audit.id }, select: { userId: true, role: true } })
    expect(members.sort((a, b) => a.userId.localeCompare(b.userId)))
      .toEqual([{ userId: auditAdmin.id, role: 'ADMIN' }, { userId: auditMember.id, role: 'MEMBER' }].sort((a, b) => a.userId.localeCompare(b.userId)))

    // Still outside it: every read and act inside refused, as before the move.
    expect(await projectRole(audit.id, orgAdmin.id)).toBeNull()
    await expect(requireProjectVisible(audit.id, orgAdmin.id)).rejects.toMatchObject({ statusCode: 404 })
    await expect(requireMayWorkInProject(audit.id, orgAdmin.id, 'Writing a task')).rejects.toMatchObject({ statusCode: 403 })
    await expect(requireProjectAdmin(audit.id, orgAdmin.id, 'Renaming')).rejects.toMatchObject({ statusCode: 403 })
    await expect(getProjectPreview({ projectId: audit.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    await expect(getProjectMemberList({ projectId: audit.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    await expect(getTasks({ projectId: audit.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    expect(await listedTo(orgAdmin.id)).not.toContain(audit.id)
  })

  it('is recorded with who, when, from and to (S22)', async () => {
    const { audit, finance, shop, orgAdmin } = await world()
    const t0 = Date.now()
    await moveProject({ projectId: audit.id, toSpaceId: shop.id }, as(orgAdmin))
    const changes = await prisma.projectChange.findMany({ where: { projectId: audit.id } })
    expect(changes).toHaveLength(1)
    expect(changes[0]).toMatchObject({ kind: 'MOVED', byId: orgAdmin.id, fromSpaceId: finance.id, toSpaceId: shop.id })
    expect(changes[0].at.getTime()).toBeGreaterThanOrEqual(t0 - 1000)
  })
})

describe('the notice goes to the project\'s admins only (S22) @SR2 @SC-2317', () => {
  it('tells its active admins, and nobody else: not its members, the spaces\' people, nor the org admin who moved it', async () => {
    const { audit, shop, orgAdmin, auditAdmin, auditMember, bothAdmin, financeMember, shopMember, guest, neither } = await world()
    const gone = await createUserWithRole('MEMBER')
    await prisma.projectMember.create({ data: { projectId: audit.id, userId: gone.id, role: 'ADMIN' } })
    await prisma.user.update({ where: { id: gone.id }, data: { deactivatedAt: new Date() } })

    await moveProject({ projectId: audit.id, toSpaceId: shop.id }, as(orgAdmin))

    const told = await prisma.notification.findMany({ where: { type: PROJECT_MOVED_TYPE } })
    expect(told.map(n => n.userId)).toEqual([auditAdmin.id])
    expect(told[0]).toMatchObject({ actorId: orgAdmin.id, actionUrl: `/projects/${audit.key}` })
    expect(told[0].title).toBe(MOVED_NOTIFICATION_TITLE('2027 audit', 'Shop'))
    expect(told[0].body).toContain('Finance')
    // SR2: the private project's name reaches nobody who can't see it.
    for (const who of [orgAdmin, auditMember, bothAdmin, financeMember, shopMember, guest, neither, gone]) {
      expect(await prisma.notification.count({ where: { userId: who.id } })).toBe(0)
    }
  })

  it('an org admin who is one of its admins is not told of their own move', async () => {
    const { launch, shop, orgAdmin, lead } = await world()
    await prisma.projectMember.create({ data: { projectId: launch.id, userId: orgAdmin.id, role: 'ADMIN' } })
    await moveProject({ projectId: launch.id, toSpaceId: shop.id }, as(orgAdmin))
    expect((await prisma.notification.findMany({ where: { type: PROJECT_MOVED_TYPE } })).map(n => n.userId)).toEqual([lead.id])
  })
})

describe('the preview (S21) @SR2 @SC-2317', () => {
  it('a private project: nobody gains or loses sight, and what stays is listed', async () => {
    const { audit, finance, shop, orgAdmin } = await world()
    const preview = await getProjectMovePreview({ projectId: audit.id, toSpaceId: shop.id }, as(orgAdmin))
    expect(preview).toEqual({
      project: { id: audit.id, key: audit.key, name: '2027 audit' },
      from: { id: finance.id, key: finance.key, name: 'Finance' },
      to: { id: shop.id, key: shop.key, name: 'Shop' },
      openToTheSpace: false,
      gain: { count: 0, people: null },
      lose: { count: 0, people: null },
      unchanged: expect.arrayContaining(['members', 'work', 'agents', 'key', 'address', 'access level', 'anything published']),
    })
    // It names none of the project's work, description or members.
    expect(JSON.stringify(preview)).not.toMatch(/Secret plans/)
    expect(await prisma.project.findUniqueOrThrow({ where: { id: audit.id } })).toMatchObject({ spaceId: finance.id })
  })

  it('open to the space: counts who gains and who loses, leaving out its members and people in both spaces', async () => {
    const { launch, shop, orgAdmin, financeMember, shopMember } = await world()
    const preview = await getProjectMovePreview({ projectId: launch.id, toSpaceId: shop.id }, as(orgAdmin))
    expect(preview.openToTheSpace).toBe(true)
    // Shop: bothAdmin (also in Finance, so already reaches it) and shopMember. Only shopMember gains.
    expect(preview.gain.count).toBe(1)
    // Finance: bothAdmin (in Shop too), financeMember, Mo and the lead (both members of the project). Only financeMember loses.
    expect(preview.lose.count).toBe(1)
    // The org admin is in neither space, so sees no space's People and gets no names.
    expect(preview.gain.people).toBeNull()
    expect(preview.lose.people).toBeNull()
    expect(JSON.stringify(preview)).not.toContain(financeMember.id)
    expect(JSON.stringify(preview)).not.toContain(shopMember.id)
  })

  it('names the people of a space only to an org admin who is its member, as its People list does', async () => {
    const { launch, shop, orgAdmin, financeMember, shopMember } = await world()
    await joinSpaceAs(shop.id, orgAdmin.id)
    const preview = await getProjectMovePreview({ projectId: launch.id, toSpaceId: shop.id }, as(orgAdmin))
    // Now in Shop, the org admin sees Shop's People, so its gainers are named: themselves among them. Finance's are not.
    expect(preview.gain.people?.map(p => p.userId).sort()).toEqual([orgAdmin.id, shopMember.id].sort())
    expect(preview.gain.count).toBe(2)
    expect(preview.lose.people).toBeNull()
    expect(preview.lose.count).toBe(1)
    expect(JSON.stringify(preview)).not.toContain(financeMember.id)
  })

  it('a missing, personal or person-space project, and a person space or missing target, answer as missing', async () => {
    const { audit, shop, orgAdmin } = await world()
    const dana = await createUser()
    const personal = await createProject({ name: 'Dana private', personalOwnerId: dana.id })
    const danaSpace = await ensurePersonSpace(dana.id)
    const mine = await ensurePersonSpace(orgAdmin.id)
    for (const call of [getProjectMovePreview, moveProject] as const) {
      await expect(call({ projectId: personal.id, toSpaceId: shop.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404, message: 'Project not found' })
      await expect(call({ projectId: crypto.randomUUID(), toSpaceId: shop.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404, message: 'Project not found' })
      for (const toSpaceId of [danaSpace, mine, crypto.randomUUID()]) {
        await expect(call({ projectId: audit.id, toSpaceId }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404, message: 'Not found' })
      }
    }
  })
})

describe('what can and can\'t move (S18, S24) @SC-2317', () => {
  it('a personal project never moves, and no project moves into a person space @SC-2297', async () => {
    const { audit, finance, shop, orgAdmin } = await world()
    const dana = await createUser()
    const personal = await createProject({ name: 'Dana private', personalOwnerId: dana.id })
    const danaSpace = await ensurePersonSpace(dana.id)
    await expect(moveProject({ projectId: personal.id, toSpaceId: shop.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    await expect(moveProject({ projectId: audit.id, toSpaceId: danaSpace }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    expect((await prisma.project.findUniqueOrThrow({ where: { id: personal.id } })).spaceId).toBe(danaSpace)
    expect((await prisma.project.findUniqueOrThrow({ where: { id: audit.id } })).spaceId).toBe(finance.id)
    expect(await prisma.projectChange.count()).toBe(0)
  })

  it('a project in the space it is already in is refused with the reason', async () => {
    const { audit, finance, orgAdmin } = await world()
    await expect(moveProject({ projectId: audit.id, toSpaceId: finance.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 409 })
    await expect(getProjectMovePreview({ projectId: audit.id, toSpaceId: finance.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 409 })
    expect(await prisma.projectChange.count()).toBe(0)
  })

  it('a closed project moves, and stays closed', async () => {
    const { audit, shop, orgAdmin, auditAdmin } = await world()
    const closedAt = new Date()
    await prisma.project.update({ where: { id: audit.id }, data: { closedAt, closedById: auditAdmin.id } })
    await expect(moveProject({ projectId: audit.id, toSpaceId: shop.id }, as(orgAdmin))).resolves.toMatchObject({ ok: true })
    expect(await prisma.project.findUniqueOrThrow({ where: { id: audit.id } })).toMatchObject({ spaceId: shop.id, closedAt })
  })
})

describe('a project open to the space follows its space @SC-2317', () => {
  it('the old space\'s member loses it from every list; the new one\'s gains it; nobody joins by themselves, and who was in it stays', async () => {
    const { launch, finance, shop, orgAdmin, financeMember, shopMember, mo } = await world()
    expect(await listedTo(financeMember.id)).toContain(launch.id)
    expect(await listedTo(shopMember.id)).not.toContain(launch.id)

    await moveProject({ projectId: launch.id, toSpaceId: shop.id }, as(orgAdmin))

    // Finance's member: gone from every list, and preview and join answer as missing.
    expect(await listedTo(financeMember.id)).not.toContain(launch.id)
    expect(await cardsOf(financeMember.id)).not.toContain(launch.id)
    expect(await spaceProjects(finance.key, financeMember.id)).not.toContain(launch.id)
    await expect(getProjectPreview({ projectId: launch.id }, as(financeMember))).rejects.toMatchObject({ statusCode: 404 })
    await expect(joinProject({ projectId: launch.id }, as(financeMember))).rejects.toMatchObject({ statusCode: 404 })

    // Shop's member: listed in each and previewed, never joined by themselves.
    expect(await listedTo(shopMember.id)).toContain(launch.id)
    expect(await cardsOf(shopMember.id)).toContain(launch.id)
    expect(await spaceProjects(shop.key, shopMember.id)).toContain(launch.id)
    await expect(getProjectPreview({ projectId: launch.id }, as(shopMember))).resolves.toMatchObject({ isMember: false, canJoin: false })
    await expect(joinProject({ projectId: launch.id }, as(shopMember))).rejects.toMatchObject({ statusCode: 403 })
    expect(await projectRole(launch.id, shopMember.id)).toBeNull()

    // Mo joined before the move: still a member, still reaches it.
    expect(await projectRole(launch.id, mo.id)).toBe('MEMBER')
    expect(await listedTo(mo.id)).toContain(launch.id)
  })
})
