/**
 * The memory note and the mark on a worker holding memory, against the real test database (collaboration section 9;
 * security rules 8, 10 and 19): Sam and Mia in a Storefront conversation.
 *
 * - The note is in Sam's Private channel, labelled with his own space: Mia's page and inbox show nothing of it, the
 *   conversation's order in the lists does not move, and no line is written in the main conversation.
 * - Only Sam answers it; *Use it here* posts it once as his own message in the main conversation, with no source place.
 * - A worker session marked as holding memory is found by the live query that stops its work when someone joins.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createAgent, createConversation, createProject, createUserWithRole, createWorkerSession } from '../../../test/factories'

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

import { offerInPrivate, liveNoteDeps } from '../privateNote'
import { answerMemoryNote, NOTE_NOT_FOUND } from '../memoryNote'
import { heldMemory, noteHeldMemory } from '../heldMemoryMark'
import { liveHeldMemoryDeps } from '../heldMemory'
import { getConversationMessages } from '../../conversationQueries'
import { getConversationInbox } from '../../inbox/getConversationInbox'
import { openJson } from '../../sealing'

const as = (user: { id: string }) => ({ user }) as never

async function world() {
  const [sam, mia] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const storefront = await createProject()
  await prisma.projectMember.createMany({ data: [
    { projectId: storefront.id, userId: sam.id, role: 'MEMBER' },
    { projectId: storefront.id, userId: mia.id, role: 'MEMBER' },
  ] })
  const kernel = await createAgent({ name: 'Kernel' })
  const conversation = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id, agentId: kernel.id })
  await prisma.conversationMember.create({ data: { conversationId: conversation.id, personId: mia.id, role: 'MEMBER', addedById: sam.id } })
  return { sam, mia, storefront, kernel, conversation }
}

const item = { itemId: 'item-1', key: 'ships', title: 'Ships on Tuesdays', body: "Sam's orders go out on Tuesdays only.", kind: 'FACT' as const, tags: [], writtenAt: '' }

async function offerNote(w: Awaited<ReturnType<typeof world>>) {
  return offerInPrivate({
    conversation: { id: w.conversation.id, home: 'PROJECT', projectId: w.storefront.id, taskId: null, openedById: w.sam.id, agentId: w.kernel.id },
    agentId: w.kernel.id,
    turn: { turnId: 'turn-1', trigger: 'MESSAGE', actingUserId: w.sam.id, inputIds: [], channelId: null },
    history: [],
  }, { ...liveNoteDeps, probe: async () => ({ certain: [item], probable: [], scores: new Map() }) })
}

describe('the Private channel @SC-2286', () => {
  describe('the memory note', () => {
    it('is in Sam\'s Private channel, labelled with his own space, and leaves no sign for Mia', async () => {
      const w = await world()
      const before = await prisma.conversation.findUniqueOrThrow({ where: { id: w.conversation.id }, select: { lastMessageAt: true } })
      const note = await offerNote(w)
      expect(note).not.toBeNull()

      const row = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: note!.id }, include: { channel: true } })
      expect(row.channel?.place).toBe(`person:${w.sam.id}`)
      expect(row.sourcePlaces).toEqual([`person:${w.sam.id}`])
      expect(await prisma.conversationMessage.count({ where: { conversationId: w.conversation.id, channelId: null } })).toBe(0)
      expect((await prisma.conversation.findUniqueOrThrow({ where: { id: w.conversation.id }, select: { lastMessageAt: true } })).lastMessageAt)
        .toEqual(before.lastMessageAt)

      const miasPage = await getConversationMessages({ conversationId: w.conversation.id, limit: 50 } as never, as(w.mia))
      expect(JSON.stringify(miasPage)).not.toMatch(/remembers|Tuesdays/)
      expect(JSON.stringify(await getConversationInbox(undefined, as(w.mia)))).not.toMatch(/remembers|Tuesdays/)
      const samsPage = await getConversationMessages({ conversationId: w.conversation.id, limit: 50 } as never, as(w.sam))
      expect(JSON.stringify(samsPage)).toMatch(/Kernel remembers: Ships on Tuesdays/)
    })

    it('is offered once per item', async () => {
      const w = await world()
      expect(await offerNote(w)).not.toBeNull()
      expect(await offerNote(w)).toBeNull()
    })

    it('is answered by Sam alone; Use it here posts it once as his own message in the main conversation', async () => {
      const w = await world()
      const note = await offerNote(w)
      await expect(answerMemoryNote({ conversationId: w.conversation.id, messageId: note!.id, answer: 'use' }, as(w.mia)))
        .rejects.toMatchObject({ statusCode: 404, message: NOTE_NOT_FOUND })

      const first = await answerMemoryNote({ conversationId: w.conversation.id, messageId: note!.id, answer: 'use' }, as(w.sam))
      expect(first.state).toBe('used')
      const again = await answerMemoryNote({ conversationId: w.conversation.id, messageId: note!.id, answer: 'use' }, as(w.sam))
      expect(again).toEqual(first)

      const shared = await prisma.conversationMessage.findMany({ where: { conversationId: w.conversation.id, channelId: null, role: 'PERSON' } })
      expect(shared).toHaveLength(1)
      expect(shared[0]!.authorId).toBe(w.sam.id)
      expect(shared[0]!.sourcePlaces).toEqual([])
      expect(openJson(shared[0]!.body)).toEqual({ text: "Shared from memory: Ships on Tuesdays. Sam's orders go out on Tuesdays only.", sharedFrom: { kind: 'memory' } })
      // A share, not a request: no turn answers it.
      expect(shared[0]).toMatchObject({ queueState: 'TAKEN', turnId: null })
      // Mia reads the share in the main conversation, and nothing else of the note.
      const miasPage = JSON.stringify(await getConversationMessages({ conversationId: w.conversation.id, limit: 50 } as never, as(w.mia)))
      expect(miasPage).toContain("Shared from memory: Ships on Tuesdays.")
      expect(miasPage).not.toMatch(/Kernel remembers|memoryNote/)
    })
  })

  describe('a worker holding memory', () => {
    it('is marked, and found by the query that stops its work when someone joins', async () => {
      const w = await world()
      const session = await createWorkerSession({
        userId: w.sam.id, agentId: w.kernel.id, conversationId: w.conversation.id, primaryOwnerType: 'project', primaryOwnerId: w.storefront.id,
        metadata: { agentId: w.kernel.id, partReaders: [w.sam.id] },
      })
      await noteHeldMemory(session.id)
      const marked = await prisma.agentSession.findUniqueOrThrow({ where: { id: session.id } })
      expect(heldMemory(marked.metadata)).toBe(true)
      expect((marked.metadata as Record<string, unknown>).partReaders).toEqual([w.sam.id])
      expect((await liveHeldMemoryDeps.sessions(w.conversation.id)).map(s => s.id)).toEqual([session.id])
      expect(await liveHeldMemoryDeps.withdrawn((await liveHeldMemoryDeps.sessions(w.conversation.id))[0]!)).toBe(true)
    })
  })
})
