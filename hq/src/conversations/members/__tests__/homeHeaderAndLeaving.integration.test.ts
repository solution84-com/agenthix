/**
 * Shared conversations against the real test database (the unit's collaboration spec, sections 3 and 12; safeguards,
 * section 6): the last person's leave deleting the conversation; work for someone who has gone refused where it is
 * admitted; a conversation of people only, where the lead never runs; changing the home, which moves nothing; the
 * header's one read; and the agent picker's projects.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createAgent, createConversation, createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))

import { appendMessage } from '../../store/messages'
import { admitMessage } from '../../coordinator/admission'
import { claimNextTurn } from '../../coordinator/claim'
import { admitToBoundary } from '../../work/boundaries'
import { mintTurnCapability } from '../../tools/mintTurnCapability'
import { startConversation } from '../../startConversation'
import { getConversationAgentChoices } from '../../primaryAgent'
import { addConversationMember, getAddPersonFacts, leaveConversation, removeConversationMember } from '../operations'
import { getConversationHeader } from '../header'
import { changeConversationHome, getHomeChoices } from '../homeChange'
import { bringInCandidates } from '../agentProjects'

const as = (user: { id: string }) => ({ user }) as never

async function world(home: 'PROJECT' | 'PERSON' = 'PROJECT') {
  const [sam, mia, leo] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const [storefront, payments] = await Promise.all([createProject({ name: 'Storefront' }), createProject({ name: 'Payments' })])
  await Promise.all([joinProjectAs(storefront.id, sam.id), joinProjectAs(storefront.id, mia.id), joinProjectAs(payments.id, sam.id)])
  const kernel = await createAgent({ name: 'Kernel' })
  await prisma.projectAgent.create({ data: { projectId: storefront.id, agentId: kernel.id } })
  const conversation = await createConversation({ openedById: sam.id, agentId: kernel.id, home, projectId: home === 'PROJECT' ? storefront.id : null })
  return { sam, mia, leo, storefront, payments, kernel, conversation }
}

const say = (conversationId: string, authorId: string, text: string) =>
  appendMessage({ conversationId, role: 'PERSON', kind: 'TEXT', body: { text } as never, authorId, clientMessageId: `${authorId}-${text}` })

describe('the home, the header and leaving @SC-2276', () => {
  describe('the last person leaving @SC-shared-members', () => {
    it('is refused without the confirmation, and deletes the conversation with it', async () => {
      const { sam, conversation } = await world()
      await expect(leaveConversation({ conversationId: conversation.id }, as(sam))).rejects.toMatchObject({ statusCode: 409 })
      await expect(prisma.conversation.findUnique({ where: { id: conversation.id } })).resolves.not.toBeNull()
      const change = await leaveConversation({ conversationId: conversation.id, deleteIfLast: true }, as(sam))
      expect(change).toMatchObject({ deleted: true, affected: [sam.id] })
      await expect(prisma.conversation.findUnique({ where: { id: conversation.id } })).resolves.toBeNull()
    })

    it('only leaves, never deletes, when someone else is still in it', async () => {
      const { sam, mia, conversation } = await world()
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      const change = await leaveConversation({ conversationId: conversation.id, deleteIfLast: true }, as(sam))
      expect(change.deleted).toBeUndefined()
      expect(change.promotedPersonId).toBe(mia.id)
      await expect(prisma.conversation.findUnique({ where: { id: conversation.id } })).resolves.not.toBeNull()
    })
  })

  describe('work for someone who has gone @SC-shared-leaving', () => {
    it('is refused where it is admitted, and no turn is minted for them', async () => {
      const { sam, mia, storefront, kernel, conversation } = await world()
      const change = await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      const [miaRow] = await prisma.conversationMember.findMany({ where: { conversationId: change.conversationId, personId: mia.id } })
      const boundary = { key: storefront.key, type: 'project' as const, id: storefront.id, name: 'Storefront' }
      await expect(admitToBoundary({ personId: mia.id, agentId: kernel.id, boundary, tool: 'start_work', conversationId: conversation.id })).resolves.toEqual({ ok: true })
      await removeConversationMember({ conversationId: conversation.id, memberId: miaRow!.id }, as(sam))
      await expect(admitToBoundary({ personId: mia.id, agentId: kernel.id, boundary, tool: 'start_work', conversationId: conversation.id }))
        .resolves.toEqual({ ok: false, reason: "you're no longer in this conversation" })
      const ref = { id: conversation.id, home: 'PROJECT' as const, projectId: storefront.id, taskId: null, openedById: sam.id, agentId: kernel.id }
      await expect(mintTurnCapability({ conversation: ref, turnId: 't1', agentId: kernel.id, actingUserId: mia.id })).rejects.toMatchObject({ code: 'forbidden' })
    })

    it('sets aside their waiting messages when a turn is claimed, and answers the others', async () => {
      const { sam, leo, conversation } = await world()
      const gone = await say(conversation.id, leo.id, 'still there?')
      const claim = await claimNextTurn(conversation.id)
      expect(claim.claimed).toBeNull()
      await expect(prisma.conversationMessage.findUniqueOrThrow({ where: { id: gone.message.id } })).resolves.toMatchObject({ queueState: 'TAKEN', turnId: null })
      await say(conversation.id, sam.id, 'hello')
      expect((await claimNextTurn(conversation.id)).claimed).toMatchObject({ actingUserId: sam.id })
    })
  })

  describe('a conversation of people only @SC-shared-header', () => {
    it('starts in its starter\'s space with no agent, never runs the lead, and its first agent becomes the lead', async () => {
      const { sam, mia, kernel } = await world()
      const started = await startConversation({ home: 'PERSON', clientMessageId: 'p1', text: 'lunch?', people: [mia.id], peopleOnly: true }, as(sam))
      const row = await prisma.conversation.findUniqueOrThrow({ where: { id: started.conversationId }, include: { members: true } })
      expect(row).toMatchObject({ home: 'PERSON', openedById: sam.id, agentId: null })
      expect(row.members.map(m => [m.personId, m.role]).sort()).toEqual([[mia.id, 'MEMBER'], [sam.id, 'ADMIN']].sort())
      expect((await claimNextTurn(started.conversationId)).claimed).toBeNull()
      await expect(prisma.conversationMessage.findUniqueOrThrow({ where: { id: started.messageId! } })).resolves.toMatchObject({ queueState: 'TAKEN', turnId: null })
      expect((await getConversationHeader({ conversationId: started.conversationId }, as(mia))).peopleOnly).toBe(true)
      // Everyone in it speaks, through the admission every message takes, and still no turn runs.
      const sent = await admitMessage({ conversationId: started.conversationId, clientMessageId: 'mia-1', text: 'yes, noon' }, mia.id)
      expect((await claimNextTurn(started.conversationId)).claimed).toBeNull()
      await expect(prisma.conversationMessage.findUniqueOrThrow({ where: { id: sent.messageId } })).resolves.toMatchObject({ queueState: 'TAKEN', turnId: null, sourcePlaces: [] })

      await addConversationMember({ conversationId: started.conversationId, agentId: kernel.id }, as(mia))
      await expect(prisma.conversation.findUniqueOrThrow({ where: { id: started.conversationId } })).resolves.toMatchObject({ agentId: kernel.id })
      expect((await claimNextTurn(started.conversationId)).claimed).toBeNull()
      // With an agent in it, every member speaks: one who cannot act in the home is answered in their own space
      // (tools/turnPlace.ts), never with the home's authority.
      await admitMessage({ conversationId: started.conversationId, clientMessageId: 'mia-2', text: '@Kernel book it' }, mia.id)
      expect((await claimNextTurn(started.conversationId)).claimed).toMatchObject({ actingUserId: mia.id })
      const kernelRow = await prisma.conversationMember.findFirstOrThrow({ where: { conversationId: started.conversationId, agentId: kernel.id } })
      await removeConversationMember({ conversationId: started.conversationId, memberId: kernelRow.id }, as(sam))
      await expect(prisma.conversation.findUniqueOrThrow({ where: { id: started.conversationId } })).resolves.toMatchObject({ agentId: null })
    })
  })

  describe("changing a conversation's home @SC-shared-home", () => {
    it('moves a space home to a project its admin works in, relabelling nothing, and offers it when someone is added', async () => {
      const { sam, mia, storefront, conversation } = await world('PERSON')
      const before = await say(conversation.id, sam.id, 'plans')
      const labelled = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: before.message.id }, select: { sourcePlaces: true } })
      await prisma.conversation.update({ where: { id: conversation.id }, data: { ledger: [{ id: 'L1', kind: 'decision', text: 'x' }] as never } })
      expect(await getAddPersonFacts({ conversationId: conversation.id, personId: mia.id }, as(sam))).toMatchObject({ homeIsAPersonsSpace: true, offerHomeChange: true })
      const choices = await getHomeChoices({ conversationId: conversation.id }, as(sam))
      expect(choices.projects.map(p => p.projectId)).toContain(storefront.id)
      expect(choices.ownSpace).toBe(false)

      const change = await changeConversationHome({ conversationId: conversation.id, to: { kind: 'project', projectId: storefront.id } }, as(sam))
      expect(change).toMatchObject({ changed: true, home: { kind: 'project', projectId: storefront.id, name: 'Storefront' } })
      const row = await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })
      expect(row).toMatchObject({ home: 'PROJECT', projectId: storefront.id, openedById: sam.id })
      await expect(prisma.conversationMessage.findUniqueOrThrow({ where: { id: before.message.id } })).resolves.toMatchObject({ sourcePlaces: labelled.sourcePlaces })
      expect(row.ledger).toEqual([{ id: 'L1', kind: 'decision', text: 'x', places: [`person:${sam.id}`] }])
    })

    it('is an admin\'s, only to a project they work in or their own space, never for a task\'s conversation', async () => {
      const { sam, mia, payments, storefront, conversation } = await world()
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      await expect(changeConversationHome({ conversationId: conversation.id, to: { kind: 'space' } }, as(mia))).rejects.toMatchObject({ statusCode: 403 })
      await expect(changeConversationHome({ conversationId: conversation.id, to: { kind: 'project', projectId: payments.id } }, as(mia))).rejects.toMatchObject({ statusCode: 403 })
      const viewer = await createUserWithRole('MEMBER')
      await joinProjectAs(payments.id, viewer.id, 'VIEWER')
      await addConversationMember({ conversationId: conversation.id, personId: viewer.id }, as(sam))
      const viewerRow = await prisma.conversationMember.findFirstOrThrow({ where: { conversationId: conversation.id, personId: viewer.id } })
      await prisma.conversationMember.update({ where: { id: viewerRow.id }, data: { role: 'ADMIN' } })
      await expect(changeConversationHome({ conversationId: conversation.id, to: { kind: 'project', projectId: payments.id } }, as(viewer))).rejects.toMatchObject({ statusCode: 403 })
      const mine = await changeConversationHome({ conversationId: conversation.id, to: { kind: 'space' } }, as(viewer))
      expect(mine.home).toMatchObject({ kind: 'space', personId: viewer.id, yours: true })
      expect((await getConversationHeader({ conversationId: conversation.id }, as(sam))).home).toMatchObject({ kind: 'space', personId: viewer.id, yours: false })
      const task = await createConversation({ openedById: sam.id, home: 'TASK', projectId: storefront.id })
      await expect(changeConversationHome({ conversationId: task.id, to: { kind: 'space' } }, as(sam))).rejects.toMatchObject({ statusCode: 409 })
    })
  })

  describe("the header's one read @SC-shared-header", () => {
    it('gives the title, the home, the others in join order with the lead, and counts', async () => {
      const { sam, mia, conversation } = await world()
      await prisma.conversation.update({ where: { id: conversation.id }, data: { title: 'Checkout is slow' } })
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      const header = await getConversationHeader({ conversationId: conversation.id }, as(mia))
      expect(header).toMatchObject({ title: 'Checkout is slow', home: { kind: 'project', name: 'Storefront' }, peopleOnly: false, role: 'MEMBER', mayChangeHome: false })
      expect(header.others.map(o => o.kind)).toEqual(['agent', 'person'])
      expect(header.others[1]!.id).toBe(sam.id)
      expect(header.counts.photosAndFiles).toBe(0)
      expect((await getConversationHeader({ conversationId: conversation.id }, as(sam))).mayChangeHome).toBe(true)
    })
  })

  describe("the agent picker and Bring Ledger in @SC-shared-start", () => {
    it('names each agent\'s projects only where the viewer can access them, and offers another agent only to someone who can', async () => {
      const { sam, mia, leo, storefront, payments, kernel, conversation } = await world('PERSON')
      await prisma.projectAgent.create({ data: { projectId: payments.id, agentId: kernel.id } })
      const ledger = await createAgent({ name: 'Ledger' })
      await prisma.projectAgent.create({ data: { projectId: storefront.id, agentId: ledger.id } })
      const forMia = (await getConversationAgentChoices({ home: 'PERSON' }, as(mia))).find(a => a.id === kernel.id)
      expect(forMia?.projects).toEqual([{ projectId: storefront.id, name: 'Storefront' }])
      const forSam = (await getConversationAgentChoices({ home: 'PERSON' }, as(sam))).find(a => a.id === kernel.id)
      expect(forSam?.projects?.map(p => p.name)).toEqual(['Payments', 'Storefront'])
      expect((await getConversationAgentChoices({ home: 'PERSON' }, as(leo))).find(a => a.id === kernel.id)?.projects).toEqual([])

      const scout = await createAgent({ name: 'Scout' })
      await expect(bringInCandidates(conversation.id, storefront.id, scout.id, sam.id)).resolves.toEqual([
        { agentId: kernel.id, name: 'Kernel', inConversation: true }, { agentId: ledger.id, name: 'Ledger', inConversation: false },
      ])
      await expect(bringInCandidates(conversation.id, storefront.id, scout.id, leo.id)).resolves.toEqual([])
    })
  })
})
