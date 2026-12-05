/**
 * Pinning a space (spaces-screens.md N6), against the real test database: any team space the person can see is
 * pinnable whatever their standing in it, kept in their pins' order; a person space never is, neither theirs (always
 * pinned) nor anyone else's; and a client before 1.10 is sent no space's pin.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createProject, createTeamSpace, createUser, createUserWithRole, joinSpaceAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { getPins } from '../queries'
import { pinItem, unpinItem } from '../actions'
import { withStatedClientVersion } from '../../server/clientScope'

const ctx = (user?: { id: string }) => ({ user }) as any

const personSpaceOf = (userId: string) =>
  prisma.space.create({ data: { name: 'Your space', key: `person-${userId}`, kind: 'PERSON', personOwnerId: userId } })

/** Finance, with its admin, a member, a guest in one of its projects, someone in neither, and an org admin. */
async function finance() {
  const space = await createTeamSpace({ name: 'Finance' })
  const [admin, member, guest, neither, orgAdmin] = await Promise.all([
    createUser(), createUser(), createUser(), createUser(), createUserWithRole('ADMIN'),
  ])
  await joinSpaceAs(space.id, admin.id, 'ADMIN')
  await joinSpaceAs(space.id, member.id)
  const project = await createProject({ spaceId: space.id, accessLevel: 'PRIVATE' })
  await prisma.projectMember.create({ data: { projectId: project.id, userId: guest.id } })
  return { space, people: { admin, member, guest, neither, orgAdmin } }
}

describe('pinning a space @SC-2301', () => {
  it('a team space is pinned by its admin, a member, a guest, someone in neither and an org admin alike', async () => {
    const { space, people } = await finance()
    for (const [who, person] of Object.entries(people)) {
      await pinItem({ kind: 'SPACE', itemId: space.id }, ctx(person))
      expect(await getPins(undefined as any, ctx(person)), who).toEqual([
        expect.objectContaining({ kind: 'SPACE', itemId: space.id, name: 'Finance', href: `/spaces/${space.key}`, avatarUrl: null }),
      ])
    }
  })

  it('keeps spaces in the order they were pinned, among the other pins', async () => {
    const me = await createUser()
    const [shop, leadership] = await Promise.all([createTeamSpace({ name: 'Shop' }), createTeamSpace({ name: 'Leadership' })])
    await pinItem({ kind: 'SPACE', itemId: leadership.id }, ctx(me))
    await pinItem({ kind: 'SPACE', itemId: shop.id }, ctx(me))
    expect((await getPins(undefined as any, ctx(me))).map((p) => p.name)).toEqual(['Leadership', 'Shop'])
  })

  it("refuses someone else's person space, their own (always pinned), and an unknown id, as not found", async () => {
    const [me, other] = await Promise.all([createUser(), createUser()])
    const [mine, theirs] = await Promise.all([personSpaceOf(me.id), personSpaceOf(other.id)])
    for (const itemId of [theirs.id, mine.id, 'no-such-space']) {
      await expect(pinItem({ kind: 'SPACE', itemId }, ctx(me))).rejects.toMatchObject({ statusCode: 404 })
    }
    expect(await prisma.pin.count({ where: { userId: me.id } })).toBe(0)
  })

  it('refuses a caller who is not signed in', async () => {
    const space = await createTeamSpace()
    await expect(pinItem({ kind: 'SPACE', itemId: space.id }, ctx())).rejects.toMatchObject({ statusCode: 401 })
  })

  it('a pin to a space that is gone is kept and not shown; unpinning takes it away', async () => {
    const me = await createUser()
    const space = await createTeamSpace()
    await pinItem({ kind: 'SPACE', itemId: space.id }, ctx(me))
    await prisma.space.delete({ where: { id: space.id } })
    expect(await getPins(undefined as any, ctx(me))).toEqual([])
    expect(await prisma.pin.count({ where: { userId: me.id } })).toBe(1)
    await unpinItem({ kind: 'SPACE', itemId: space.id }, ctx(me))
    expect(await prisma.pin.count({ where: { userId: me.id } })).toBe(0)
  })

  it('a client before 1.10 is sent no space pin, and its other pins as they were', async () => {
    const me = await createUser()
    const space = await createTeamSpace()
    const project = await createProject({ name: 'Agenthix' })
    await prisma.projectMember.create({ data: { projectId: project.id, userId: me.id } })
    await pinItem({ kind: 'SPACE', itemId: space.id }, ctx(me))
    await pinItem({ kind: 'PROJECT', itemId: project.id }, ctx(me))
    const older = await withStatedClientVersion('1.9', () => getPins(undefined as any, ctx(me)))
    expect(older.map((p) => p.kind)).toEqual(['PROJECT'])
    const current = await withStatedClientVersion('1.10', () => getPins(undefined as any, ctx(me)))
    expect(current.map((p) => p.kind)).toEqual(['SPACE', 'PROJECT'])
  })
})

describe("pinning Your space's Workroom @SC-2301", () => {
  it("is refused as not found: Your space is always there, so its Workroom is never a pin; a team project's Workroom is pinned", async () => {
    const me = await createUser()
    const agent = await createAgent()
    const mine = await createProject({ personalOwnerId: me.id, personalSpace: true, accessLevel: 'PRIVATE', agents: { create: { agentId: agent.id } } })
    const team = await createProject({ agents: { create: { agentId: agent.id } } })
    await prisma.projectMember.create({ data: { projectId: team.id, userId: me.id } })
    await expect(pinItem({ kind: 'WORKROOM', itemId: mine.id }, ctx(me))).rejects.toMatchObject({ statusCode: 404 })
    expect(await prisma.pin.count({ where: { userId: me.id } })).toBe(0)
    await pinItem({ kind: 'WORKROOM', itemId: team.id }, ctx(me))
    expect(await prisma.pin.count({ where: { userId: me.id, kind: 'WORKROOM', itemId: team.id } })).toBe(1)
  })
})
