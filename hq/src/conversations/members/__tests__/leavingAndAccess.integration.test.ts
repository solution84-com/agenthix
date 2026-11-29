/**
 * What leaving, removal and losing access do in a shared conversation, against the real test database (adr-0209;
 * collaboration security rules 12, 13 and 22; safeguards, section 6):
 *
 * - leaving the organisation, erasing a person and leaving a project never close or delete a conversation other
 *   people are in because its opener goes: the person's membership ends, with succession, and a conversation only
 *   they were in is closed or deleted as before;
 * - leaving or being removed stops the person's work there, and losing access to a place stops their work there.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createConversation, createProject, createTestTask, createUserWithRole } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { removePerson } from '../../../settings/leaving'
import { erasePerson } from '../../../settings/erasePerson'
import { closeProjectConversations } from '../../closing'
import { createOperation } from '../../store/operations'
import { sealText } from '../../sealing'
import { addConversationMember, leaveConversation, removeConversationMember } from '../operations'
import { stopWorkNoLongerEntitled } from '../../work/stopping'

const as = (user: { id: string }) => ({ user }) as never

/** Sam's conversation, homed in Storefront (or Sam's space), with Mia added; and Sam's own conversation, only Sam's. */
async function world(home: 'PROJECT' | 'PERSON' = 'PROJECT') {
  const [admin, sam, mia] = await Promise.all([createUserWithRole('ADMIN'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const storefront = await createProject()
  await prisma.projectMember.createMany({ data: [
    { projectId: storefront.id, userId: admin.id, role: 'ADMIN' },
    { projectId: storefront.id, userId: sam.id, role: 'MEMBER' },
    { projectId: storefront.id, userId: mia.id, role: 'MEMBER' },
  ] })
  const shared = await createConversation({ openedById: sam.id, home, projectId: home === 'PROJECT' ? storefront.id : null })
  const alone = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id })
  return { admin, sam, mia, storefront, shared, alone }
}

async function withMia(w: Awaited<ReturnType<typeof world>>) {
  await addConversationMember({ conversationId: w.shared.id, personId: w.mia.id }, as(w.sam))
}

let key = 0
function work(conversationId: string, projectId: string, personId: string, state: 'RUNNING' | 'QUEUED' | 'WAITING_FOR_APPROVAL' = 'QUEUED') {
  return createOperation(prisma, {
    data: {
      conversationId, kind: 'TOOL', mode: 'BACKGROUND', toolName: 'web_search', idempotencyKey: `k-${++key}`, state,
      title: sealText('Some work'), authorisedById: personId, boundaryType: 'project', boundaryId: projectId,
      continuation: { authorisedById: personId, authorisingTurnId: 't', nextStep: 'then this', depth: 1 },
    },
  })
}

const stateOf = async (id: string) => (await prisma.operation.findUniqueOrThrow({ where: { id } })).state
const statusOf = async (id: string) => (await prisma.conversation.findUniqueOrThrow({ where: { id } })).status
const membersOf = async (id: string) => prisma.conversationMember.findMany({ where: { conversationId: id, personId: { not: null } }, orderBy: { joinedAt: 'asc' } })

describe('leaving, and losing access @SC-2277', () => {
  describe('leaving the organisation (rules 12, 13 and 22)', () => {
    it('keeps a conversation other people are in, takes Sam out of it with Mia made admin, and closes the one only Sam was in', async () => {
      const w = await world()
      await withMia(w)
      await removePerson({ userId: w.sam.id }, as(w.admin))
      expect(await statusOf(w.shared.id)).toBe('ACTIVE')
      const left = await membersOf(w.shared.id)
      expect(left.map(m => [m.personId, m.role])).toEqual([[w.mia.id, 'ADMIN']])
      expect(await statusOf(w.alone.id)).toBe('CLOSED')
    })

    it("a space home passes to the longest-standing admin's own space in the same step (rule 22)", async () => {
      const w = await world('PERSON')
      await withMia(w)
      await removePerson({ userId: w.sam.id }, as(w.admin))
      const after = await prisma.conversation.findUniqueOrThrow({ where: { id: w.shared.id } })
      expect(after.openedById).toBe(w.mia.id)
      expect(after.status).toBe('ACTIVE')
    })

    it("stops Sam's work in the conversation they left and clears their next steps", async () => {
      const w = await world()
      await withMia(w)
      const op = await work(w.shared.id, w.storefront.id, w.sam.id)
      await removePerson({ userId: w.sam.id }, as(w.admin))
      expect(await stateOf(op.id)).toBe('CANCELLED')
      expect((await prisma.operation.findUniqueOrThrow({ where: { id: op.id } })).continuation).toBeNull()
    })
  })

  describe('erasing a person (rule 14: nothing of others is deleted)', () => {
    it('deletes only the conversation nobody else is in; the shared one stays, with Mia its admin', async () => {
      const w = await world()
      await withMia(w)
      await prisma.user.update({ where: { id: w.sam.id }, data: { deactivatedAt: new Date(), displayName: 'Sam Okafor' } })
      await erasePerson({ userId: w.sam.id, confirm: 'Sam Okafor' }, as(w.admin))
      expect(await prisma.conversation.findUnique({ where: { id: w.shared.id } })).not.toBeNull()
      expect((await membersOf(w.shared.id)).map(m => [m.personId, m.role])).toEqual([[w.mia.id, 'ADMIN']])
      expect(await prisma.conversation.findUnique({ where: { id: w.alone.id } })).toBeNull()
    })
  })

  describe("a person's own conversations are those no other person is in, whoever opened them", () => {
    /** Opened by Sam, with Mia in it as admin; with `samLeft`, Sam has since left it and Mia is the last person. */
    async function miasNow(samLeft: boolean) {
      const w = await world()
      await prisma.conversationMember.create({ data: { conversationId: w.shared.id, personId: w.mia.id, role: 'ADMIN', addedById: w.sam.id } })
      if (samLeft) await prisma.conversationMember.deleteMany({ where: { conversationId: w.shared.id, personId: w.sam.id } })
      else await prisma.conversationMember.updateMany({ where: { conversationId: w.shared.id, personId: w.sam.id }, data: { role: 'MEMBER' } })
      await prisma.user.update({ where: { id: w.mia.id }, data: { displayName: 'Mia Haddad' } })
      return w
    }

    it('erasing Mia deletes a conversation Sam opened and left, where she is the last person', async () => {
      const w = await miasNow(true)
      await prisma.user.update({ where: { id: w.mia.id }, data: { deactivatedAt: new Date() } })
      await erasePerson({ userId: w.mia.id, confirm: 'Mia Haddad' }, as(w.admin))
      expect(await prisma.conversation.findUnique({ where: { id: w.shared.id } })).toBeNull()
      expect(await prisma.conversation.findUnique({ where: { id: w.alone.id } })).not.toBeNull()
    })

    it('erasing Mia keeps a conversation Sam opened and is still in: her row goes, and Sam becomes admin', async () => {
      const w = await miasNow(false)
      await prisma.user.update({ where: { id: w.mia.id }, data: { deactivatedAt: new Date() } })
      await erasePerson({ userId: w.mia.id, confirm: 'Mia Haddad' }, as(w.admin))
      expect(await prisma.conversation.findUnique({ where: { id: w.shared.id } })).not.toBeNull()
      expect((await membersOf(w.shared.id)).map(m => [m.personId, m.role])).toEqual([[w.sam.id, 'ADMIN']])
    })

    it('removing Mia from the organisation closes a conversation Sam opened and left, where she is the last person', async () => {
      const w = await miasNow(true)
      await removePerson({ userId: w.mia.id }, as(w.admin))
      expect(await statusOf(w.shared.id)).toBe('CLOSED')
      expect(await statusOf(w.alone.id)).toBe('ACTIVE')
    })

    it('Mia leaving the project closes a Storefront conversation Sam opened and left, where she is the last person', async () => {
      const w = await miasNow(true)
      await prisma.$transaction(tx => closeProjectConversations(tx, w.storefront.id, 'LEFT_PROJECT', [w.mia.id]))
      expect(await statusOf(w.shared.id)).toBe('CLOSED')
      expect(await statusOf(w.alone.id)).toBe('ACTIVE')
    })
  })

  describe('succession chooses only among people still in the organisation (rule 12)', () => {
    it('Sam leaving makes Mia admin, not Dana, who joined before her but has left the organisation', async () => {
      const w = await world()
      const dana = await createUserWithRole('MEMBER', { deactivatedAt: new Date() })
      await prisma.conversationMember.create({ data: { conversationId: w.shared.id, personId: dana.id, role: 'MEMBER', addedById: w.sam.id } })
      await withMia(w)
      await leaveConversation({ conversationId: w.shared.id }, as(w.sam))
      const after = await membersOf(w.shared.id)
      expect(after.find(m => m.personId === w.mia.id)!.role).toBe('ADMIN')
      expect(after.find(m => m.personId === dana.id)!.role).toBe('MEMBER')
    })
  })

  describe('leaving a project (rule 13)', () => {
    it('closes only the conversations no one else is in', async () => {
      const w = await world()
      await withMia(w)
      await prisma.$transaction(tx => closeProjectConversations(tx, w.storefront.id, 'LEFT_PROJECT', [w.sam.id]))
      expect(await statusOf(w.shared.id)).toBe('ACTIVE')
      expect(await statusOf(w.alone.id)).toBe('CLOSED')
    })

    it("closes a conversation whose people all leave together", async () => {
      const w = await world()
      await withMia(w)
      await prisma.$transaction(tx => closeProjectConversations(tx, w.storefront.id, 'LEFT_PROJECT', [w.sam.id, w.mia.id]))
      expect(await statusOf(w.shared.id)).toBe('CLOSED')
    })
  })

  describe('leaving or being removed stops work (rule 22)', () => {
    it("Mia leaving stops her queued work and her pending approval, and leaves Sam's", async () => {
      const w = await world()
      await withMia(w)
      const [hers, waiting, his] = await Promise.all([
        work(w.shared.id, w.storefront.id, w.mia.id), work(w.shared.id, w.storefront.id, w.mia.id, 'WAITING_FOR_APPROVAL'),
        work(w.shared.id, w.storefront.id, w.sam.id),
      ])
      await leaveConversation({ conversationId: w.shared.id }, as(w.mia))
      expect(await stateOf(hers.id)).toBe('CANCELLED')
      expect(await stateOf(waiting.id)).toBe('CANCELLED')
      expect(await stateOf(his.id)).toBe('QUEUED')
    })

    it('an admin removing Mia stops her work too', async () => {
      const w = await world()
      await withMia(w)
      const hers = await work(w.shared.id, w.storefront.id, w.mia.id)
      const row = (await membersOf(w.shared.id)).find(m => m.personId === w.mia.id)!
      await removeConversationMember({ conversationId: w.shared.id, memberId: row.id }, as(w.sam))
      expect(await stateOf(hers.id)).toBe('CANCELLED')
    })
  })

  describe('losing access to a place stops work there (rule 13)', () => {
    it("Mia losing Storefront stops her work there; she stays a member, and Sam's work goes on", async () => {
      const w = await world()
      await withMia(w)
      const [hers, his] = await Promise.all([work(w.shared.id, w.storefront.id, w.mia.id), work(w.shared.id, w.storefront.id, w.sam.id)])
      await prisma.projectMember.deleteMany({ where: { projectId: w.storefront.id, userId: w.mia.id } })
      await stopWorkNoLongerEntitled({ personIds: [w.mia.id] })
      expect(await stateOf(hers.id)).toBe('CANCELLED')
      expect(await stateOf(his.id)).toBe('QUEUED')
      expect((await membersOf(w.shared.id)).some(m => m.personId === w.mia.id)).toBe(true)
    })

    it('the sweep, with nobody named, finds work whose person was taken out by any path', async () => {
      const w = await world()
      await withMia(w)
      const hers = await work(w.shared.id, w.storefront.id, w.mia.id)
      await prisma.conversationMember.deleteMany({ where: { conversationId: w.shared.id, personId: w.mia.id } })
      await stopWorkNoLongerEntitled()
      expect(await stateOf(hers.id)).toBe('CANCELLED')
    })

    it('leaves a task conversation\'s work alone', async () => {
      const w = await world()
      const task = await createTestTask({ data: { title: 'Release', number: 1, projectId: w.storefront.id, onBehalfOfUserId: w.sam.id } })
      const thread = await createConversation({ openedById: w.sam.id, home: 'TASK', projectId: w.storefront.id, taskId: task.id })
      const op = await work(thread.id, w.storefront.id, w.mia.id)
      await prisma.projectMember.deleteMany({ where: { projectId: w.storefront.id, userId: w.mia.id } })
      await stopWorkNoLongerEntitled()
      expect(await stateOf(op.id)).toBe('QUEUED')
    })
  })
})
