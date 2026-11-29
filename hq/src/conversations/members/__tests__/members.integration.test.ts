/**
 * Shared conversations against the real test database: the member record and its operations (adr-0209; collaboration
 * security rules 12 and 22), and the one reading rule at the reads hq makes for a person (adr-0206; rules 2, 10, 14
 * and 21 as far as this lane routes them). The leak test adds a member without access to a place and checks each
 * surface.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createConversation, createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')
vi.mock('../../coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))

import { appendMessage } from '../../store/messages'
import { createOperation } from '../../store/operations'
import { getConversationMessages, getConversations } from '../../conversationQueries'
import { getConversationInbox } from '../../inbox/getConversationInbox'
import { getArchivedConversations } from '../../archive/operations'
import { getConversationActivity, getOperationResult } from '../../work/activity'
import { getConversationDeletePreview, deleteConversation } from '../../work/deleting'
import { renameConversation } from '../../rename'
import { requireConversationReader } from '../../readingRule'
import { partReaderDeps } from '../../../comments/readers'
import { projectPlace } from '../../sourcePlaces'
import { sealText } from '../../sealing'
import {
  addConversationMember, getAddPersonFacts, getConversationMembers, leaveConversation, removeConversationMember, setConversationMemberRole,
} from '../operations'
import { removePersonEverywhere } from '../membership'

const as = (user: { id: string }) => ({ user }) as never

/** Sam's conversation in Storefront with Mia; only Sam can access Payments, where one piece of work was done. */
async function world(home: 'PROJECT' | 'PERSON' = 'PROJECT') {
  const [sam, mia, leo] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const [storefront, payments] = await Promise.all([createProject(), createProject()])
  await Promise.all([joinProjectAs(storefront.id, sam.id), joinProjectAs(storefront.id, mia.id), joinProjectAs(payments.id, sam.id)])
  const conversation = await createConversation({ openedById: sam.id, home, projectId: home === 'PROJECT' ? storefront.id : null })
  return { sam, mia, leo, storefront, payments, conversation }
}

function work(conversationId: string, projectId: string, samId: string, title: string, state: 'RUNNING' | 'COMPLETED') {
  return createOperation(prisma, {
    data: {
      conversationId, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: `k-${title}`, state,
      title: sealText(title), authorisedById: samId, boundaryType: 'project', boundaryId: projectId,
    },
  })
}

async function paymentsWork(conversationId: string, paymentsId: string, samId: string) {
  const operation = await work(conversationId, paymentsId, samId, 'Refunds last week', 'RUNNING')
  await appendMessage({ conversationId, role: 'PLATFORM', kind: 'RESULT', body: { title: 'Refunds last week', summary: 'Seven refunds, 412 in all', outcome: 'done' } as never, operationId: operation.id })
  return operation
}

const texts = (page: { messages: { body: unknown }[] }) => page.messages.map(m => JSON.stringify(m.body))

describe('members of a conversation @SC-2275', () => {
  describe('members and admins @SC-shared-members', () => {
    it('lets any member add anyone in the organisation, whatever the home, and the newcomer reads it', async () => {
      const { sam, mia, leo, conversation } = await world()
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      await addConversationMember({ conversationId: conversation.id, personId: leo.id }, as(mia))
      await expect(requireConversationReader(conversation.id, leo.id)).resolves.toMatchObject({ id: conversation.id })
      const view = await getConversationMembers({ conversationId: conversation.id }, as(leo))
      expect(view.members.map(m => [m.whoId, m.role])).toEqual([[sam.id, 'ADMIN'], [mia.id, 'MEMBER'], [leo.id, 'MEMBER']])
      expect(view.role).toBe('MEMBER')
    })

    it('gives a project admin who is not in it no access and no say', async () => {
      const { sam, mia, storefront, conversation } = await world()
      const projectAdmin = await createUserWithRole('ADMIN')
      await joinProjectAs(storefront.id, projectAdmin.id, 'ADMIN')
      await expect(requireConversationReader(conversation.id, projectAdmin.id)).rejects.toMatchObject({ statusCode: 404 })
      await expect(addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(projectAdmin))).rejects.toMatchObject({ statusCode: 404 })
      await expect(getConversationMembers({ conversationId: conversation.id }, as(projectAdmin))).rejects.toMatchObject({ statusCode: 404 })
      expect(await prisma.conversationMember.count({ where: { conversationId: conversation.id } })).toBe(1)
      expect(sam.id).toBeTruthy()
    })

    it('lets only an admin remove, promote, rename or delete', async () => {
      const { sam, mia, leo, conversation } = await world()
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      await addConversationMember({ conversationId: conversation.id, personId: leo.id }, as(sam))
      const rows = await prisma.conversationMember.findMany({ where: { conversationId: conversation.id } })
      const of = (id: string) => rows.find(r => r.personId === id)!.id
      await expect(removeConversationMember({ conversationId: conversation.id, memberId: of(leo.id) }, as(mia))).rejects.toMatchObject({ statusCode: 403 })
      await expect(setConversationMemberRole({ conversationId: conversation.id, memberId: of(mia.id), role: 'ADMIN' }, as(mia))).rejects.toMatchObject({ statusCode: 403 })
      await expect(renameConversation({ conversationId: conversation.id, title: 'Mine now' } as never, as(mia))).rejects.toMatchObject({ statusCode: 403 })
      await expect(deleteConversation({ conversationId: conversation.id }, as(mia))).rejects.toMatchObject({ statusCode: 403 })
      await removeConversationMember({ conversationId: conversation.id, memberId: of(leo.id) }, as(sam))
      await expect(requireConversationReader(conversation.id, leo.id)).rejects.toMatchObject({ statusCode: 404 })
    })

    it('never makes an agent an admin, and never demotes the last admin', async () => {
      const { sam, conversation } = await world()
      await addConversationMember({ conversationId: conversation.id, agentId: conversation.agentId! }, as(sam))
      const rows = await prisma.conversationMember.findMany({ where: { conversationId: conversation.id } })
      const agentRow = rows.find(r => r.agentId)!
      await expect(setConversationMemberRole({ conversationId: conversation.id, memberId: agentRow.id, role: 'ADMIN' }, as(sam))).rejects.toMatchObject({ statusCode: 409 })
      const own = rows.find(r => r.personId === sam.id)!
      await expect(setConversationMemberRole({ conversationId: conversation.id, memberId: own.id, role: 'MEMBER' }, as(sam))).rejects.toMatchObject({ statusCode: 409 })
      expect((await prisma.conversationMember.findUniqueOrThrow({ where: { id: agentRow.id } })).role).toBe('MEMBER')
    })

    it('is never left without an admin: the longest-standing member takes over when the last admin leaves', async () => {
      const { sam, mia, leo, conversation } = await world()
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      await addConversationMember({ conversationId: conversation.id, personId: leo.id }, as(sam))
      expect((await getConversationMembers({ conversationId: conversation.id }, as(sam))).leavingMakesAdmin).toBe(mia.id)
      await expect(leaveConversation({ conversationId: conversation.id }, as(sam))).resolves.toMatchObject({ promotedPersonId: mia.id })
      const admins = await prisma.conversationMember.findMany({ where: { conversationId: conversation.id, role: 'ADMIN' } })
      expect(admins.map(a => a.personId)).toEqual([mia.id])
      await expect(requireConversationReader(conversation.id, sam.id)).rejects.toMatchObject({ statusCode: 404 })
    })

    it("passes a home that is the leaver's own space to the new admin's space in the same step", async () => {
      const { sam, mia, conversation } = await world('PERSON')
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      await expect(leaveConversation({ conversationId: conversation.id }, as(sam))).resolves.toMatchObject({ homePassedTo: mia.id })
      expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })).openedById).toBe(mia.id)
    })

    it('passes it on too when an admin removes its owner, and when its owner leaves the organisation', async () => {
      const { sam, mia, conversation } = await world('PERSON')
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      const miaRow = await prisma.conversationMember.findFirstOrThrow({ where: { conversationId: conversation.id, personId: mia.id } })
      await setConversationMemberRole({ conversationId: conversation.id, memberId: miaRow.id, role: 'ADMIN' }, as(sam))
      const samRow = await prisma.conversationMember.findFirstOrThrow({ where: { conversationId: conversation.id, personId: sam.id } })
      await removeConversationMember({ conversationId: conversation.id, memberId: samRow.id }, as(mia))
      expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })).openedById).toBe(mia.id)

      const other = await world('PERSON')
      await addConversationMember({ conversationId: other.conversation.id, personId: other.mia.id }, as(other.sam))
      await removePersonEverywhere(other.sam.id)
      const after = await prisma.conversation.findUniqueOrThrow({ where: { id: other.conversation.id }, include: { members: true } })
      expect(after.openedById).toBe(other.mia.id)
      expect(after.members.map(m => [m.personId, m.role])).toEqual([[other.mia.id, 'ADMIN']])
    })

    it('does not let the last person leave: they delete it instead', async () => {
      const { sam, conversation } = await world()
      expect((await getConversationMembers({ conversationId: conversation.id }, as(sam))).leavingDeletes).toBe(true)
      await expect(leaveConversation({ conversationId: conversation.id }, as(sam))).rejects.toMatchObject({ statusCode: 409 })
    })

    it('refuses to add someone who has left the organisation', async () => {
      const { sam, mia, conversation } = await world()
      await prisma.user.update({ where: { id: mia.id }, data: { deactivatedAt: new Date() } })
      await expect(addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))).rejects.toMatchObject({ statusCode: 409 })
      await expect(getAddPersonFacts({ conversationId: conversation.id, personId: mia.id }, as(sam))).resolves.toMatchObject({ leftOrganisation: true })
    })
  })

  describe('what the adder is told first @SC-shared-joining', () => {
    it('names and counts only places the adder can access that the newcomer cannot', async () => {
      const { sam, mia, leo, payments, conversation } = await world()
      await paymentsWork(conversation.id, payments.id, sam.id)
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      const asSam = await getAddPersonFacts({ conversationId: conversation.id, personId: leo.id }, as(sam))
      expect(asSam.wontSee.map(w => [w.place, w.earlierMessages])).toContainEqual([projectPlace(payments.id), 1])
      const asMia = await getAddPersonFacts({ conversationId: conversation.id, personId: leo.id }, as(mia))
      expect(asMia.wontSee.map(w => w.place)).not.toContain(projectPlace(payments.id))
      expect(JSON.stringify(asMia)).not.toContain(payments.id)
    })

    it("tells the newcomer alone, once, which earlier messages they aren't shown, naming an open project only", async () => {
      const { sam, mia, leo, payments, conversation } = await world()
      await prisma.project.update({ where: { id: payments.id }, data: { accessLevel: 'OPEN' } })
      await paymentsWork(conversation.id, payments.id, sam.id)
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      const hers = texts(await getConversationMessages({ conversationId: conversation.id }, as(mia))).join()
      expect(hers).toContain(`Earlier messages from ${payments.name} aren't shown to you.`)
      expect(hers).not.toMatch(/\b1\b.*aren't shown/)
      expect(texts(await getConversationMessages({ conversationId: conversation.id }, as(sam))).join()).not.toContain("aren't shown to you")
      // A private project is not named: one plain sentence instead.
      await prisma.project.update({ where: { id: payments.id }, data: { accessLevel: 'PRIVATE' } })
      await addConversationMember({ conversationId: conversation.id, personId: leo.id }, as(sam))
      const his = texts(await getConversationMessages({ conversationId: conversation.id }, as(leo))).join()
      expect(his).toContain("Some earlier messages aren't shown to you.")
      expect(his).not.toContain(payments.name)
    })

    it('names the home the newcomer cannot access before any work was done there, with nothing to count (design review 1, finding 7)', async () => {
      const { sam, mia, leo, storefront, conversation } = await world()
      await appendMessage({ conversationId: conversation.id, role: 'PERSON', kind: 'TEXT', body: { text: 'Launch timing?' }, authorId: sam.id, clientMessageId: 'plain' })
      const asSam = await getAddPersonFacts({ conversationId: conversation.id, personId: leo.id }, as(sam))
      expect(asSam.wontSee.map(w => [w.place, w.name, w.earlierMessages])).toEqual([[projectPlace(storefront.id), storefront.name, 0]])
      // Mia can access the home: nothing to warn of.
      expect((await getAddPersonFacts({ conversationId: conversation.id, personId: mia.id }, as(sam))).wontSee).toEqual([])
    })

    it('says when the conversation is one only the adder reads', async () => {
      const { sam, mia, conversation } = await world()
      await expect(getAddPersonFacts({ conversationId: conversation.id, personId: mia.id }, as(sam))).resolves.toMatchObject({ onlyYouRead: true, answersUsedYourMemory: false })
    })
  })

  describe('a member without access to a place sees nothing of it @SC-shared-leak', () => {
    async function withMia() {
      const w = await world()
      await appendMessage({ conversationId: w.conversation.id, role: 'PERSON', kind: 'TEXT', body: { text: 'Can someone check last week?' }, authorId: w.sam.id, clientMessageId: 'ask' })
      const operation = await paymentsWork(w.conversation.id, w.payments.id, w.sam.id)
      await addConversationMember({ conversationId: w.conversation.id, personId: w.mia.id }, as(w.sam))
      return { ...w, operation }
    }

    it("shows her the request, a person's own words, and not the result", async () => {
      const { sam, mia, conversation } = await withMia()
      const hers = texts(await getConversationMessages({ conversationId: conversation.id }, as(mia)))
      expect(hers.join()).toContain('Can someone check last week?')
      expect(hers.join()).not.toContain('Seven refunds')
      expect(texts(await getConversationMessages({ conversationId: conversation.id }, as(sam))).join()).toContain('Seven refunds')
    })

    it('keeps it out of her list preview and her unread count', async () => {
      const { sam, mia, conversation } = await withMia()
      const row = (await getConversationInbox(undefined, as(mia))).conversations.find(c => c.id === conversation.id)!
      expect(row.lastLine?.text ?? '').not.toContain('Seven refunds')
      expect(row.unread).toBe(1)
      expect(row.working).toBe(false)
      const his = (await getConversationInbox(undefined, as(sam))).conversations.find(c => c.id === conversation.id)!
      expect(his.working).toBe(true)
      expect((await getConversations({ home: 'PROJECT', projectId: conversation.projectId! }, as(mia))).map(c => c.id)).toContain(conversation.id)
    })

    it('keeps it out of the work sheet and answers its result as work that is not there', async () => {
      const { sam, mia, conversation, operation } = await withMia()
      expect((await getConversationActivity({ conversationId: conversation.id }, as(mia))).operations).toEqual([])
      await expect(getOperationResult({ conversationId: conversation.id, operationId: operation.id }, as(mia))).rejects.toMatchObject({ statusCode: 404 })
      await expect(getOperationResult({ conversationId: conversation.id, operationId: operation.id }, as(sam))).resolves.toMatchObject({ title: 'Refunds last week' })
    })

    it('keeps it out of a search of archived conversations', async () => {
      const { sam, mia, conversation } = await withMia()
      await prisma.operation.updateMany({ where: { conversationId: conversation.id }, data: { state: 'COMPLETED' } })
      await prisma.conversation.update({ where: { id: conversation.id }, data: { status: 'ARCHIVED', title: null } })
      const find = (who: { id: string }, query: string) => getArchivedConversations({ home: 'PROJECT', projectId: conversation.projectId!, query }, as(who))
      expect((await find(sam, 'check last week')).conversations).toHaveLength(1)
      expect((await find(mia, 'check last week')).conversations).toHaveLength(1)
      expect((await find(mia, 'seven refunds')).conversations).toHaveLength(0)
    })

    it('counts in the delete dialog only what its viewer may see', async () => {
      const { sam, mia, conversation } = await withMia()
      const miaRow = await prisma.conversationMember.findFirstOrThrow({ where: { conversationId: conversation.id, personId: mia.id } })
      await setConversationMemberRole({ conversationId: conversation.id, memberId: miaRow.id, role: 'ADMIN' }, as(sam))
      const hers = await getConversationDeletePreview({ conversationId: conversation.id }, as(mia))
      // Hers: Sam's question, hq's lines that Sam added her and made her an admin, and her own newcomer's line; never
      // the Payments result.
      expect(hers.messages).toBe(4)
      expect(hers.stops.join()).not.toContain('Refunds')
      // His: the question and the result, and the two membership lines; never her newcomer's line.
      expect((await getConversationDeletePreview({ conversationId: conversation.id }, as(sam))).messages).toBe(4)
    })

    it('counts her out of the readers of a channel she cannot access', async () => {
      const { sam, mia, payments, conversation } = await withMia()
      const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: projectPlace(payments.id) } })
      await expect(partReaderDeps.readers(conversation.id, null)).resolves.toEqual([sam.id, mia.id])
      await expect(partReaderDeps.readers(conversation.id, channel.id)).resolves.toEqual([sam.id])
    })

    it('hides earlier work in the home from someone added who cannot access the home', async () => {
      const { sam, leo, storefront, conversation } = await withMia()
      const op = await work(conversation.id, storefront.id, sam.id, 'Checkout speed', 'COMPLETED')
      await appendMessage({ conversationId: conversation.id, role: 'PLATFORM', kind: 'RESULT', body: { title: 'Checkout speed', summary: 'The cart query is slow', outcome: 'done' } as never, operationId: op.id })
      await addConversationMember({ conversationId: conversation.id, personId: leo.id }, as(sam))
      const his = texts(await getConversationMessages({ conversationId: conversation.id }, as(leo))).join()
      expect(his).not.toContain('The cart query is slow')
      expect(his).not.toContain('Seven refunds')
    })

    it('hides a place from a member the moment they lose it', async () => {
      const { sam, payments, conversation } = await withMia()
      await prisma.projectMember.deleteMany({ where: { projectId: payments.id, userId: sam.id } })
      expect(texts(await getConversationMessages({ conversationId: conversation.id }, as(sam))).join()).not.toContain('Seven refunds')
    })
  })
})
