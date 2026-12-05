/**
 * Removing a person is never refused (spaces spec S9d; SR14), against the real test DB. Each project they are the
 * last admin of is listed by name only, never with its members; the org admin removing them becomes each one's admin
 * by a take-over, recorded and its members told, in Remove's one transaction, so no project is left without an admin
 * and the person's sessions, connections, runs and spaces all end. Naming anyone else as a next admin is refused.
 */
import { describe, it, expect, vi } from 'vitest'
import crypto from 'node:crypto'
import { prisma } from '../../test/db'
import { createUserWithRole, createProject, createTeamSpace, createTestTask, joinSpaceAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { removePerson } from '../leaving'
import { getRemovalHandovers } from '../removalHandover'
import { isProjectMember, projectRole } from '../../projects/membership'
import { spacesWithNoAdmin } from '../../spaces/spacesWithNoAdmin'

const ctx = (userId: string) => ({ user: { id: userId } }) as any

let taskNumber = 0

/** Dana, signed in on a browser, a phone and a connection, in a space, with a run going on her behalf. */
async function dana() {
  const person = await createUserWithRole('MEMBER')
  const auth = await prisma.auth.create({ data: { userId: person.id } })
  await prisma.session.create({ data: { id: crypto.randomUUID(), userId: auth.id, expiresAt: new Date(Date.now() + 60_000) } })
  await prisma.mobileAuthToken.create({ data: { userId: person.id, token: crypto.randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + 60_000) } })
  await prisma.personConnection.create({
    data: { userId: person.id, name: 'Laptop', tokenHash: crypto.randomBytes(32).toString('hex'), tokenPrefix: 'pc_', expiresAt: new Date(Date.now() + 60_000) },
  })
  const space = await createTeamSpace()
  await prisma.spaceMember.create({ data: { spaceId: space.id, userId: person.id, role: 'ADMIN' } })
  return person
}

async function privateProjectOf(adminId: string, name: string, others: { id: string; role: 'MEMBER' | 'VIEWER' | 'ADMIN' }[] = []) {
  const project = await createProject({ name, accessLevel: 'PRIVATE' })
  await prisma.projectMember.createMany({ data: [
    { projectId: project.id, userId: adminId, role: 'ADMIN' },
    ...others.map(o => ({ projectId: project.id, userId: o.id, role: o.role })),
  ] })
  return project
}

const left = async (userId: string) => (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).deactivatedAt

describe('removing the last admin of a private project with other members, and of one with none @SR14 @SC-2319', () => {
  it("names neither project's members, the org admin takes each over, and the person's sessions, connections, runs and spaces end", async () => {
    const robin = await createUserWithRole('ADMIN')
    const person = await dana()
    const [priya, viewer, gone] = await Promise.all([
      createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER', { deactivatedAt: new Date() }),
    ])
    const audit = await privateProjectOf(person.id, '2027 audit')
    const ops = await privateProjectOf(person.id, 'Finance operations', [{ id: priya.id, role: 'MEMBER' }, { id: viewer.id, role: 'VIEWER' }])
    await prisma.projectMember.create({ data: { projectId: ops.id, userId: gone.id, role: 'MEMBER' } })
    const task = await createTestTask({ data: {
      title: 'Reconcile', projectId: audit.id, number: ++taskNumber, onBehalfOfUserId: person.id, runOnBehalfOfUserId: person.id,
    } as any })

    await expect(getRemovalHandovers({ userId: person.id }, ctx(robin.id))).resolves.toMatchObject({
      lastAdminOf: [{ id: audit.id, key: audit.key, name: '2027 audit' }, { id: ops.id, key: ops.key, name: 'Finance operations' }],
    })

    await removePerson({ userId: person.id }, ctx(robin.id))

    expect(await left(person.id)).not.toBeNull()
    for (const project of [audit, ops]) {
      expect(await projectRole(project.id, robin.id)).toBe('ADMIN')
      expect(await isProjectMember(project.id, person.id)).toBe(false)
      expect(await prisma.projectChange.findMany({ where: { projectId: project.id }, select: { kind: true, byId: true } }))
        .toEqual([{ kind: 'TAKEN_OVER', byId: robin.id }])
    }
    // Its members are told, and none of them is made its admin by Remove.
    expect(await projectRole(ops.id, priya.id)).toBe('MEMBER')
    expect(await projectRole(ops.id, viewer.id)).toBe('VIEWER')
    const told = await prisma.notification.findMany({ where: { type: 'project_taken_over' }, select: { userId: true, actorId: true } })
    expect(told.map(n => n.userId).sort()).toEqual([priya.id, viewer.id].sort())
    expect(told.every(n => n.actorId === robin.id)).toBe(true)
    expect(await prisma.notification.count({ where: { type: 'project_handed_on' } })).toBe(0)

    expect(await prisma.session.count({ where: { auth: { userId: person.id } } })).toBe(0)
    expect(await prisma.mobileAuthToken.count({ where: { userId: person.id } })).toBe(0)
    expect(await prisma.personConnection.count({ where: { userId: person.id, revokedAt: null } })).toBe(0)
    expect(await prisma.spaceMember.count({ where: { userId: person.id } })).toBe(0)
    // No run is theirs any more, and every site is told to end theirs.
    expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).runOnBehalfOfUserId).toBeNull()
    const held = await prisma.heldSiteInstruction.findMany()
    expect(held.length).toBeGreaterThan(0)
    for (const row of held) expect(row).toMatchObject({ method: 'membership.personLeftOrganisation', params: { userId: person.id } })
  })
})

describe('removePerson — the org admin is the only next admin (S9d) @SC-2319', () => {
  it('takes a confirmation naming the org admin themselves for each project', async () => {
    const robin = await createUserWithRole('ADMIN')
    const person = await dana()
    const audit = await privateProjectOf(person.id, '2027 audit')
    await removePerson({ userId: person.id, nextAdmins: [{ projectId: audit.id, userId: robin.id }] }, ctx(robin.id))
    expect(await projectRole(audit.id, robin.id)).toBe('ADMIN')
    expect(await prisma.projectChange.count({ where: { projectId: audit.id, kind: 'TAKEN_OVER' } })).toBe(1)
  })

  it('refuses any other person named as next admin, a project they are not the last admin of, and two for one, without naming a member, changing nothing', async () => {
    const robin = await createUserWithRole('ADMIN')
    const person = await dana()
    const [priya, outsider] = await Promise.all([createUserWithRole('MEMBER', { displayName: 'Priya' }), createUserWithRole('MEMBER')])
    const a = await privateProjectOf(person.id, 'Audit', [{ id: priya.id, role: 'MEMBER' }])
    const shared = await privateProjectOf(priya.id, 'Shared', [{ id: person.id, role: 'ADMIN' }])

    for (const nextAdmins of [
      [{ projectId: a.id, userId: priya.id }],
      [{ projectId: a.id, userId: outsider.id }],
      [{ projectId: a.id, userId: person.id }],
      [{ projectId: shared.id, userId: robin.id }],
      [{ projectId: a.id, userId: robin.id }, { projectId: a.id, userId: robin.id }],
    ]) {
      const err = await removePerson({ userId: person.id, nextAdmins }, ctx(robin.id)).catch((e: unknown) => e)
      expect(err).toMatchObject({ statusCode: 400 })
      expect((err as Error).message).not.toMatch(/Priya/)
    }
    expect(await left(person.id)).toBeNull()
    expect(await prisma.projectChange.count()).toBe(0)
    expect(await projectRole(a.id, priya.id)).toBe('MEMBER')
    expect(await projectRole(a.id, robin.id)).toBeNull()
    expect(await prisma.spaceMember.count({ where: { userId: person.id } })).toBe(1)
  })

  it('an org admin already one of its members is made its admin by the same take-over', async () => {
    const robin = await createUserWithRole('ADMIN')
    const person = await dana()
    const audit = await privateProjectOf(person.id, '2027 audit', [{ id: robin.id, role: 'MEMBER' }])
    await removePerson({ userId: person.id }, ctx(robin.id))
    expect(await projectRole(audit.id, robin.id)).toBe('ADMIN')
    expect(await prisma.projectChange.findMany({ where: { projectId: audit.id }, select: { kind: true, byId: true } }))
      .toEqual([{ kind: 'TAKEN_OVER', byId: robin.id }])
  })

  it('lists nothing for someone who is no project\'s last admin, and only to an org admin', async () => {
    const robin = await createUserWithRole('ADMIN')
    const person = await dana()
    const other = await createUserWithRole('MEMBER')
    await privateProjectOf(other.id, 'Theirs', [{ id: person.id, role: 'ADMIN' }])
    await expect(getRemovalHandovers({ userId: person.id }, ctx(robin.id))).resolves.toMatchObject({ lastAdminOf: [] })
    await expect(getRemovalHandovers({ userId: person.id }, ctx(other.id))).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('Remove says which spaces will have no admin (spaces spec S8)', () => {
  it('names each team space they are the only active admin of, and none another admin still runs', async () => {
    const robin = await createUserWithRole('ADMIN')
    const person = await createUserWithRole('MEMBER')
    const [priya, gone] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER', { deactivatedAt: new Date() })])
    const finance = await createTeamSpace({ name: 'Finance' })
    const legal = await createTeamSpace({ name: 'Legal' })
    const shared = await createTeamSpace({ name: 'Shared' })
    const asMember = await createTeamSpace({ name: 'Only a member' })
    await joinSpaceAs(finance.id, person.id, 'ADMIN')
    await joinSpaceAs(finance.id, priya.id, 'MEMBER')
    await joinSpaceAs(legal.id, person.id, 'ADMIN')
    await joinSpaceAs(legal.id, gone.id, 'ADMIN')
    await joinSpaceAs(shared.id, person.id, 'ADMIN')
    await joinSpaceAs(shared.id, priya.id, 'ADMIN')
    await joinSpaceAs(asMember.id, person.id, 'MEMBER')

    const handovers = await getRemovalHandovers({ userId: person.id }, ctx(robin.id))

    expect(handovers.lastAdminOfSpaces).toEqual([
      { id: finance.id, key: finance.key, name: 'Finance' },
      { id: legal.id, key: legal.key, name: 'Legal' },
    ])
    // What it says is what Remove does: those spaces are left with no admin, for an org admin to appoint one.
    await removePerson({ userId: person.id }, ctx(robin.id))
    const noAdmin = (await spacesWithNoAdmin()).map(s => s.id)
    expect(noAdmin).toEqual(expect.arrayContaining([finance.id, legal.id]))
    expect(noAdmin).not.toContain(shared.id)
  })
})
