/**
 * Every conversation that worked in a project, against the real test database (collaboration, *Screens*: the chat's
 * right nav and the Conversations tab): homed there, or holding a record the viewer may see sourced from it. A
 * conversation is listed only to someone in it, only by what they may see of it, and only to someone who can access
 * the project.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { addMember, createConversation, createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { getProjectConversations } from '../projectConversations'

const ctx = (user: { id: string }) => ({ user })

async function work(conversationId: string, authorisedById: string, sourcePlaces: string[]) {
  await prisma.operation.create({
    data: {
      conversationId, kind: 'TOOL', mode: 'FOREGROUND', toolName: 'run', idempotencyKey: `w-${Math.random()}`,
      state: 'COMPLETED', title: 'sealed', authorisedById, sourcePlaces,
    } as any,
  })
}

async function world() {
  const sam = await createUserWithRole('MEMBER')
  const mia = await createUserWithRole('MEMBER')
  const leo = await createUserWithRole('MEMBER')
  const storefront = await createProject({ name: 'Storefront' })
  const payments = await createProject({ name: 'Payments' })
  await joinProjectAs(storefront.id, sam.id)
  await joinProjectAs(storefront.id, mia.id)
  await joinProjectAs(payments.id, sam.id)
  return { sam, mia, leo, storefront, payments }
}

const ids = (rows: { id: string }[]) => rows.map(r => r.id).sort()

describe('the conversations that worked in a project', () => {
  it('lists those homed there and those whose records came from there, a conversation that worked in two under both', async () => {
    const { sam, storefront, payments } = await world()
    const homed = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id })
    const worked = await createConversation({ openedById: sam.id })
    await work(worked.id, sam.id, [`project:${payments.id}`])
    await work(worked.id, sam.id, [`project:${storefront.id}`])
    const elsewhere = await createConversation({ openedById: sam.id })

    expect(ids(await getProjectConversations({ projectId: storefront.id }, ctx(sam)))).toEqual([homed.id, worked.id].sort())
    expect(ids(await getProjectConversations({ projectId: payments.id }, ctx(sam)))).toEqual([worked.id])
    expect(ids(await getProjectConversations({ projectId: storefront.id }, ctx(sam)))).not.toContain(elsewhere.id)
  })

  it('lists a conversation only by what the viewer may see of it: a record with a place they lack lists nothing', async () => {
    const { sam, mia, storefront, payments } = await world()
    const both = await createConversation({ openedById: sam.id })
    await addMember(both.id, mia.id)
    await work(both.id, sam.id, [`project:${storefront.id}`, `project:${payments.id}`])

    expect(ids(await getProjectConversations({ projectId: storefront.id, filter: 'all' }, ctx(sam)))).toEqual([both.id])
    expect(await getProjectConversations({ projectId: storefront.id, filter: 'all' }, ctx(mia))).toEqual([])
  })

  it('never lists a conversation to someone not in it, and tells someone outside the project it does not exist', async () => {
    const { sam, mia, leo, storefront, payments } = await world()
    await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id })
    expect(await getProjectConversations({ projectId: storefront.id, filter: 'all' }, ctx(mia))).toEqual([])
    await expect(getProjectConversations({ projectId: payments.id }, ctx(mia))).rejects.toMatchObject({ statusCode: 404 })
    await expect(getProjectConversations({ projectId: storefront.id }, ctx(leo))).rejects.toMatchObject({ statusCode: 404 })
  })

  it('My conversations is every one the viewer is in, each saying whether they started it; all is the same for now', async () => {
    const { sam, mia, storefront } = await world()
    const samStarted = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id })
    await addMember(samStarted.id, mia.id)
    const miaStarted = await createConversation({ openedById: mia.id, home: 'PROJECT', projectId: storefront.id })

    const mine = await getProjectConversations({ projectId: storefront.id }, ctx(mia))
    expect(ids(mine)).toEqual([samStarted.id, miaStarted.id].sort())
    expect(Object.fromEntries(mine.map(r => [r.id, r.openedByMe]))).toEqual({ [samStarted.id]: false, [miaStarted.id]: true })
    expect(ids(await getProjectConversations({ projectId: storefront.id, filter: 'all' }, ctx(mia)))).toEqual(ids(mine))
  })
})

describe('what a row says of who is in it and where it worked', () => {
  it('names its members but the viewer, and only the projects of records the viewer may see', async () => {
    const { sam, mia, storefront, payments } = await world()
    const both = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id })
    await addMember(both.id, mia.id)
    await work(both.id, sam.id, [`project:${storefront.id}`])
    await work(both.id, sam.id, [`project:${payments.id}`])

    const [his] = await getProjectConversations({ projectId: storefront.id }, ctx(sam))
    expect(his!.workedIn).toEqual([payments.id, storefront.id].sort())
    expect(his!.members?.others.map(o => o.id)).toContain(mia.id)
    expect(his!.members?.others.map(o => o.id)).not.toContain(sam.id)

    const [hers] = await getProjectConversations({ projectId: storefront.id }, ctx(mia))
    // Payments' work is hidden from her: it neither lists nor counts.
    expect(hers!.workedIn).toEqual([storefront.id])
    expect(hers!.members?.others.map(o => o.id)).toContain(sam.id)
  })
})
