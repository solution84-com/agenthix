/**
 * Team spaces and their people (spaces spec §3, S8, S9, S9a, S12; SR10), against the real test DB. An org admin
 * creates a space with its first admins and changes its key; its admins change its own fields and its people; a space
 * always keeps an admin; one whose last admin left shows "No admin" to org admins, who appoint one. A person space is
 * reached by none of it. Each act is tried as an org admin, a space admin, a space member, a guest in one of its
 * projects and someone in nothing there.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createTeamSpace, createUserWithRole, ensureExecutionSite, joinProjectAs, joinSpaceAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { appointSpaceAdmin, changeSpaceKey, createSpace, updateSpace } from '../spaceActions'
import { addSpaceMember, getSpacePeople, removeSpaceMember, setSpaceMemberRole } from '../spacePeople'
import { getSpacesWithNoAdmin } from '../spacesWithNoAdmin'
import { ensurePersonSpace } from '../defaultSpaces'
import { isSpaceMember } from '../spaceMembership'

const as = (user: { id: string } | undefined) => ({ user }) as any
const roleIn = async (spaceId: string, userId: string) =>
  (await prisma.spaceMember.findUnique({ where: { spaceId_userId: { spaceId, userId } } }))?.role ?? null

/** Finance with its admin and a member, a guest in one of its projects, someone in nothing, and an org admin. */
async function finance() {
  const [orgAdmin, spaceAdmin, member, guest, neither] = await Promise.all([
    createUserWithRole('ADMIN'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
  ])
  const space = await createTeamSpace({ name: 'Finance', key: `finance-${Math.random().toString(36).slice(2, 8)}` })
  await joinSpaceAs(space.id, spaceAdmin.id, 'ADMIN')
  await joinSpaceAs(space.id, member.id, 'MEMBER')
  const launch = await createProject({ name: 'Launch costing', accessLevel: 'PRIVATE', spaceId: space.id })
  await joinProjectAs(launch.id, guest.id, 'ADMIN')
  return { space, orgAdmin, spaceAdmin, member, guest, neither, launch }
}

beforeEach(async () => {
  await ensureExecutionSite()
})

describe('creating a team space @SC-2303', () => {
  it('an org admin creates one with its first admins, and is not made its admin or member (S9)', async () => {
    const [orgAdmin, sam, priya] = await Promise.all([createUserWithRole('ADMIN'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
    const made = await createSpace({ name: ' Finance ', key: 'Finance', description: 'Money', adminIds: [sam.id, priya.id, sam.id] }, as(orgAdmin))
    expect(made).toMatchObject({ name: 'Finance', key: 'finance', description: 'Money' })
    expect((await prisma.space.findUniqueOrThrow({ where: { id: made.id } })).kind).toBe('TEAM')
    expect(await roleIn(made.id, sam.id)).toBe('ADMIN')
    expect(await roleIn(made.id, priya.id)).toBe('ADMIN')
    expect(await isSpaceMember(made.id, orgAdmin.id)).toBe(false)
  })

  it('is refused to everyone but an org admin, making nothing', async () => {
    const { spaceAdmin, member, guest, neither } = await finance()
    const before = await prisma.space.count()
    for (const who of [spaceAdmin, member, guest, neither]) {
      await expect(createSpace({ name: 'Shop', key: 'shop', adminIds: [who.id] }, as(who))).rejects.toMatchObject({ statusCode: 403 })
    }
    await expect(createSpace({ name: 'Shop', key: 'shop', adminIds: [neither.id] }, as(undefined))).rejects.toMatchObject({ statusCode: 401 })
    expect(await prisma.space.count()).toBe(before)
  })

  it('needs at least one admin, each a person in the organisation now', async () => {
    const orgAdmin = await createUserWithRole('ADMIN')
    const left = await createUserWithRole('MEMBER')
    await prisma.user.update({ where: { id: left.id }, data: { deactivatedAt: new Date() } })
    await expect(createSpace({ name: 'Shop', key: 'shop', adminIds: [] }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 400 })
    await expect(createSpace({ name: 'Shop', key: 'shop' } as any, as(orgAdmin))).rejects.toMatchObject({ statusCode: 400 })
    await expect(createSpace({ name: 'Shop', key: 'shop', adminIds: [left.id] }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 400 })
    await expect(createSpace({ name: 'Shop', key: 'shop', adminIds: ['no-such-person'] }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 400 })
    expect(await prisma.space.count({ where: { key: 'shop' } })).toBe(0)
  })

  it('refuses a malformed key, a reserved one and one in use', async () => {
    const [orgAdmin, sam] = await Promise.all([createUserWithRole('ADMIN'), createUserWithRole('MEMBER')])
    for (const key of ['', 'x', 'shop product', '9shop', 'shop-', 'a--b', 'x'.repeat(33), 'general', 'GENERAL', `person-${sam.id}`, 'person-x']) {
      await expect(createSpace({ name: 'Shop', key, adminIds: [sam.id] }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 400 })
    }
    await createSpace({ name: 'Shop', key: 'shop', adminIds: [sam.id] }, as(orgAdmin))
    await expect(createSpace({ name: 'Shop again', key: 'SHOP', adminIds: [sam.id] }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 409 })
    expect(await prisma.space.count({ where: { name: 'Shop again' } })).toBe(0)
  })
})

describe("a team space's key and its own fields @SC-2306", () => {
  it('only an org admin changes its key, never General\'s, and never to a reserved or taken one', async () => {
    const { space, orgAdmin, spaceAdmin, member, guest, neither } = await finance()
    for (const who of [spaceAdmin, member, guest, neither]) {
      await expect(changeSpaceKey({ spaceId: space.id, key: 'money' }, as(who))).rejects.toMatchObject({ statusCode: 403 })
    }
    await expect(changeSpaceKey({ spaceId: space.id, key: 'money' }, as(orgAdmin))).resolves.toMatchObject({ key: 'money' })
    await expect(changeSpaceKey({ spaceId: space.id, key: 'general' }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 400 })
    const other = await createTeamSpace({ name: 'Shop', key: 'shop' })
    await expect(changeSpaceKey({ spaceId: other.id, key: 'money' }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 409 })
    const general = await createTeamSpace({ name: 'General', key: 'general' })
    await expect(changeSpaceKey({ spaceId: general.id, key: 'everyone' }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 400 })
  })

  it("its admins change its name, description and default site; an org admin who isn't one, a member, a guest and a neither are refused", async () => {
    const { space, orgAdmin, spaceAdmin, member, guest, neither } = await finance()
    const site = await prisma.executionSite.create({ data: { siteId: 'finance-site', label: 'Finance site', status: 'ONLINE', isDefault: false } })
    for (const who of [orgAdmin, member, guest, neither]) {
      await expect(updateSpace({ spaceId: space.id, name: 'Money' }, as(who))).rejects.toMatchObject({ statusCode: 403 })
    }
    await updateSpace({ spaceId: space.id, name: 'Money', description: 'Ledgers', siteId: 'finance-site' }, as(spaceAdmin))
    expect(await prisma.space.findUniqueOrThrow({ where: { id: space.id } })).toMatchObject({ name: 'Money', description: 'Ledgers', defaultSiteId: site.id })
    await updateSpace({ spaceId: space.id, description: '', siteId: null }, as(spaceAdmin))
    expect(await prisma.space.findUniqueOrThrow({ where: { id: space.id } })).toMatchObject({ name: 'Money', description: null, defaultSiteId: null })
    await expect(updateSpace({ spaceId: space.id, name: '  ' }, as(spaceAdmin))).rejects.toMatchObject({ statusCode: 400 })
    await expect(updateSpace({ spaceId: space.id, siteId: 'no-such-site' }, as(spaceAdmin))).rejects.toMatchObject({ statusCode: 400 })
  })

  it('reaches no person space, which answers as a missing one does (S2) @SC-2297', async () => {
    const [orgAdmin, dana] = await Promise.all([createUserWithRole('ADMIN'), createUserWithRole('MEMBER')])
    const yours = await ensurePersonSpace(dana.id)
    const refusals = [
      () => changeSpaceKey({ spaceId: yours, key: 'dana' }, as(orgAdmin)),
      () => appointSpaceAdmin({ spaceId: yours, userId: orgAdmin.id }, as(orgAdmin)),
      () => updateSpace({ spaceId: yours, name: 'Mine' }, as(dana)),
      () => addSpaceMember({ spaceId: yours, userId: orgAdmin.id }, as(dana)),
      () => getSpacePeople({ key: `person-${dana.id}` }, as(dana)),
      () => changeSpaceKey({ spaceId: 'no-such-space', key: 'dana' }, as(orgAdmin)),
    ]
    for (const r of refusals) await expect(r()).rejects.toMatchObject({ statusCode: 404, message: 'Not found' })
    expect(await prisma.spaceMember.count({ where: { spaceId: yours } })).toBe(0)
    expect(await prisma.space.findUniqueOrThrow({ where: { id: yours } })).toMatchObject({ key: `person-${dana.id}`, name: 'Your space' })
  })
})

describe("a team space's people (S8, S12) @SR10 @SC-2304", () => {
  it('its admins add people, make and unmake admins, and remove people; nobody else does', async () => {
    const { space, orgAdmin, spaceAdmin, member, guest, neither } = await finance()
    const newcomer = await createUserWithRole('MEMBER')
    for (const who of [orgAdmin, member, guest, neither]) {
      await expect(addSpaceMember({ spaceId: space.id, userId: newcomer.id }, as(who))).rejects.toMatchObject({ statusCode: 403 })
      await expect(setSpaceMemberRole({ spaceId: space.id, userId: member.id, role: 'ADMIN' }, as(who))).rejects.toMatchObject({ statusCode: 403 })
      await expect(removeSpaceMember({ spaceId: space.id, userId: member.id }, as(who))).rejects.toMatchObject({ statusCode: 403 })
    }
    expect(await roleIn(space.id, newcomer.id)).toBeNull()

    await addSpaceMember({ spaceId: space.id, userId: newcomer.id }, as(spaceAdmin))
    expect(await roleIn(space.id, newcomer.id)).toBe('MEMBER')
    await expect(addSpaceMember({ spaceId: space.id, userId: newcomer.id }, as(spaceAdmin))).rejects.toMatchObject({ statusCode: 409 })
    await setSpaceMemberRole({ spaceId: space.id, userId: newcomer.id, role: 'ADMIN' }, as(spaceAdmin))
    expect(await roleIn(space.id, newcomer.id)).toBe('ADMIN')
    await setSpaceMemberRole({ spaceId: space.id, userId: newcomer.id, role: 'MEMBER' }, as(spaceAdmin))
    await removeSpaceMember({ spaceId: space.id, userId: newcomer.id }, as(spaceAdmin))
    expect(await roleIn(space.id, newcomer.id)).toBeNull()
    await expect(removeSpaceMember({ spaceId: space.id, userId: newcomer.id }, as(spaceAdmin))).rejects.toMatchObject({ statusCode: 404 })
    await expect(setSpaceMemberRole({ spaceId: space.id, userId: member.id, role: 'OWNER' as any }, as(spaceAdmin))).rejects.toMatchObject({ statusCode: 400 })
  })

  it('refuses removing or demoting the last admin, with the reason, and changes nothing @SC-2305', async () => {
    const { space, spaceAdmin, member } = await finance()
    await expect(removeSpaceMember({ spaceId: space.id, userId: spaceAdmin.id }, as(spaceAdmin)))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/Finance needs at least one admin\. Make someone else an admin first\. Nothing was changed\./) })
    await expect(setSpaceMemberRole({ spaceId: space.id, userId: spaceAdmin.id, role: 'MEMBER' }, as(spaceAdmin)))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/needs at least one admin/) })
    expect(await roleIn(space.id, spaceAdmin.id)).toBe('ADMIN')

    // An admin who has left counts for nothing: the one still here is the last.
    const left = await createUserWithRole('MEMBER')
    await joinSpaceAs(space.id, left.id, 'ADMIN')
    await prisma.user.update({ where: { id: left.id }, data: { deactivatedAt: new Date() } })
    await expect(removeSpaceMember({ spaceId: space.id, userId: spaceAdmin.id }, as(spaceAdmin))).rejects.toMatchObject({ statusCode: 400 })

    // With a second admin here, either may step down.
    await setSpaceMemberRole({ spaceId: space.id, userId: member.id, role: 'ADMIN' }, as(spaceAdmin))
    await removeSpaceMember({ spaceId: space.id, userId: spaceAdmin.id }, as(spaceAdmin))
    expect(await roleIn(space.id, spaceAdmin.id)).toBeNull()
    await expect(setSpaceMemberRole({ spaceId: space.id, userId: member.id, role: 'MEMBER' }, as(member))).rejects.toMatchObject({ statusCode: 400 })
  })

  it('two admins stepping down at once leave one of them admin, every time @SC-2305', async () => {
    const { space, spaceAdmin, member } = await finance()
    // A race shows only some of the time, so it is run several times over.
    for (let round = 0; round < 8; round++) {
      await prisma.spaceMember.updateMany({ where: { spaceId: space.id, userId: { in: [spaceAdmin.id, member.id] } }, data: { role: 'ADMIN' } })
      await Promise.allSettled([
        setSpaceMemberRole({ spaceId: space.id, userId: spaceAdmin.id, role: 'MEMBER' }, as(spaceAdmin)),
        setSpaceMemberRole({ spaceId: space.id, userId: member.id, role: 'MEMBER' }, as(member)),
      ])
      expect(await prisma.spaceMember.count({ where: { spaceId: space.id, role: 'ADMIN' } })).toBe(1)
    }
  })

  it("People lists the space's members with their roles, admins first, and never a project's members", async () => {
    const { space, spaceAdmin, member, guest, launch } = await finance()
    const outsider = await createUserWithRole('MEMBER')
    // A private project's member who is not in the space.
    await joinProjectAs(launch.id, outsider.id, 'MEMBER')
    const people = await getSpacePeople({ key: space.key }, as(member))
    expect(people.people.map(p => [p.userId, p.role])).toEqual([[spaceAdmin.id, 'ADMIN'], [member.id, 'MEMBER']])
    expect(people.youAreAdmin).toBe(false)
    expect(people.people.map(p => p.userId)).not.toContain(outsider.id)
    expect(people.people.map(p => p.userId)).not.toContain(guest.id)
    expect((await getSpacePeople({ key: space.key }, as(spaceAdmin))).youAreAdmin).toBe(true)
  })

  it('People is read by the space\'s members only: a guest, a neither and an org admin outside it are refused', async () => {
    const { space, orgAdmin, guest, neither } = await finance()
    for (const who of [orgAdmin, guest, neither]) {
      await expect(getSpacePeople({ key: space.key }, as(who))).rejects.toMatchObject({ statusCode: 403 })
    }
    await expect(getSpacePeople({ key: 'no-such-space' }, as(guest))).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('"No admin" (S8, S9a) @SC-2305', () => {
  it('a space whose last admin left shows to org admins only, who appoint one without joining it themselves', async () => {
    const { space, orgAdmin, spaceAdmin, member, guest, neither } = await finance()
    expect((await getSpacesWithNoAdmin(undefined, as(orgAdmin))).map(s => s.id)).not.toContain(space.id)
    await prisma.user.update({ where: { id: spaceAdmin.id }, data: { deactivatedAt: new Date() } })
    expect(await getSpacesWithNoAdmin(undefined, as(orgAdmin))).toEqual(expect.arrayContaining([{ id: space.id, name: 'Finance', key: space.key }]))
    for (const who of [member, guest, neither]) {
      await expect(getSpacesWithNoAdmin(undefined, as(who))).rejects.toMatchObject({ statusCode: 403 })
      await expect(appointSpaceAdmin({ spaceId: space.id, userId: who.id }, as(who))).rejects.toMatchObject({ statusCode: 403 })
    }
    await appointSpaceAdmin({ spaceId: space.id, userId: member.id }, as(orgAdmin))
    expect(await roleIn(space.id, member.id)).toBe('ADMIN')
    expect(await isSpaceMember(space.id, orgAdmin.id)).toBe(false)
    expect((await getSpacesWithNoAdmin(undefined, as(orgAdmin))).map(s => s.id)).not.toContain(space.id)
    // Once it has an admin, its admins appoint the rest.
    await expect(appointSpaceAdmin({ spaceId: space.id, userId: neither.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('a space role touches no project (S6) @SC-2304', () => {
  it('no space act adds, removes or changes a project member', async () => {
    const { space, orgAdmin, spaceAdmin, member, launch } = await finance()
    const before = await prisma.projectMember.findMany({ orderBy: [{ projectId: 'asc' }, { userId: 'asc' }] })
    const sam = await createUserWithRole('MEMBER')
    const made = await createSpace({ name: 'Shop', key: 'shop', adminIds: [sam.id] }, as(orgAdmin))
    await addSpaceMember({ spaceId: space.id, userId: sam.id, role: 'ADMIN' }, as(spaceAdmin))
    await setSpaceMemberRole({ spaceId: space.id, userId: member.id, role: 'ADMIN' }, as(spaceAdmin))
    await removeSpaceMember({ spaceId: space.id, userId: member.id }, as(sam))
    await updateSpace({ spaceId: made.id, name: 'Shop floor' }, as(sam))
    expect(await prisma.projectMember.findMany({ orderBy: [{ projectId: 'asc' }, { userId: 'asc' }] })).toEqual(before)
    expect(await prisma.projectMember.count({ where: { projectId: launch.id, userId: { in: [sam.id, spaceAdmin.id] } } })).toBe(0)
  })
})
