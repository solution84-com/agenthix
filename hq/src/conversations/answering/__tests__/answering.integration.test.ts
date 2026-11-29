/**
 * Who answers a shared conversation's messages, against the real test database (the unit's collaboration spec, section
 * 7, and members: a mention adding an agent): a mention goes to the agent named, several agents answer in turn, the
 * lead decides on the light model where several people read (a fake model: no provider is called), nobody answers a
 * conversation of people only, and where one person reads the conversation's agent answers, as today.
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
vi.mock('../../coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))
// The lead's light model: what it says is set per test, and nothing reaches a provider.
const lead = vi.hoisted(() => ({ said: '{"answer": []}', asked: 0 }))
vi.mock('../lead', async importOriginal => ({
  ...(await importOriginal<object>()),
  askLead: async (_deps: unknown, _ref: unknown, _asker: unknown, agents: { id: string; handle: string }[]) => {
    lead.asked += 1
    const { readLeadVerdict } = await import('../plan')
    return readLeadVerdict(lead.said, agents as never)
  },
}))

import { appendMessage } from '../../store/messages'
import { claimNextTurn } from '../../coordinator/claim'
import { releaseLock } from '../../coordinator/lock'
import { partFilter } from '../../members/parts'
import { addPerson, leave } from '../../members/membership'
import { answeringFor, type AnsweringDeps } from '../answering'
import { joinMentionedAgents } from '../mentions'

const deps: AnsweringDeps = {
  model: { complete: async () => { throw new Error('no model in this test') } },
  appendMessage,
  events: { message: () => {} },
  record: { finish: async (turnId, end) => (await prisma.inferenceTurn.updateMany({ where: { id: turnId }, data: { state: end.state, endedAt: end.at } })).count === 1 },
  part: (c, channelId) => partFilter(c, channelId),
  now: () => new Date(),
}

async function world(opts: { people?: number; agents?: number } = {}) {
  const sam = await createUserWithRole('MEMBER')
  const kernel = await createAgent({ name: 'Kernel', handle: `kernel${Date.now() % 100000}${Math.floor(Math.random() * 1000)}` })
  const conversation = await createConversation({ openedById: sam.id, agentId: (opts.agents ?? 1) > 0 ? kernel.id : null })
  const scout = await createAgent({ name: 'Scout', handle: `scout${Date.now() % 100000}${Math.floor(Math.random() * 1000)}` })
  const mia = await createUserWithRole('MEMBER')
  if ((opts.people ?? 2) > 1) await addPerson(conversation.id, sam.id, mia.id)
  return { sam, mia, kernel, scout, conversation }
}

async function say(conversationId: string, authorId: string, text: string) {
  return (await appendMessage({ conversationId, role: 'PERSON', kind: 'TEXT', body: { text }, authorId, clientMessageId: `m-${Math.random()}` })).message
}

/** Claims the next turn and decides who answers it; the lock is let go after, as the scheduler does. */
async function next(conversationId: string) {
  const { claimed } = await claimNextTurn(conversationId)
  if (!claimed) return null
  const answering = await answeringFor(claimed, deps)
  await releaseLock(prisma, conversationId, claimed.turnId)
  return answering
}

const agentOf = (a: Awaited<ReturnType<typeof next>>) => (a?.kind === 'answer' ? a.claimed.conversation.agentId : null)

describe('who answers @SC-2278', () => {
  describe('who answers @SC-shared-answering', () => {
    it('a mention of an agent not in it adds it as a member, and it answers; the lead stays out', async () => {
      const { sam, scout, conversation } = await world()
      const text = `@${scout.handle} can you check this?`
      await say(conversation.id, sam.id, text)
      expect(await joinMentionedAgents({ ...conversation, home: 'PERSON' } as never, text, sam.id, null)).toEqual([scout.id])
      expect(await prisma.conversationMember.findFirst({ where: { conversationId: conversation.id, agentId: scout.id } })).not.toBeNull()
      const asked = lead.asked
      expect(agentOf(await next(conversation.id))).toBe(scout.id)
      expect(lead.asked).toBe(asked)
      const turn = await prisma.inferenceTurn.findFirstOrThrow({ where: { conversationId: conversation.id } })
      expect(turn.agentId).toBe(scout.id)
    })

    it('a mention in a channel adds nobody', async () => {
      const { sam, scout, conversation } = await world()
      expect(await joinMentionedAgents({ ...conversation, home: 'PERSON' } as never, `@${scout.handle} hi`, sam.id, 'ch-1')).toEqual([])
    })

    it('an agent outside a shared project home is not added by a mention', async () => {
      const sam = await createUserWithRole('MEMBER')
      const storefront = await createProject()
      await joinProjectAs(storefront.id, sam.id)
      const ledger = await createAgent({ handle: `ledger${Math.floor(Math.random() * 1e6)}` })
      const conversation = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id })
      expect(await joinMentionedAgents(conversation as never, `@${ledger.handle} look`, sam.id, null)).toEqual([])
    })

    it('several mentions: each agent answers the same message, one turn each, in the order written', async () => {
      const { sam, kernel, scout, conversation } = await world()
      await prisma.conversationMember.create({ data: { conversationId: conversation.id, agentId: scout.id } })
      const message = await say(conversation.id, sam.id, `@${scout.handle} and @${kernel.handle}, what do you think?`)
      expect(agentOf(await next(conversation.id))).toBe(scout.id)
      const second = await next(conversation.id)
      expect(agentOf(second)).toBe(kernel.id)
      expect(second?.kind === 'answer' && second.claimed.inputIds).toEqual([message.id])
      expect(second?.kind === 'answer' && second.claimed.actingUserId).toBe(sam.id)
      expect(await next(conversation.id)).toBeNull()
    })

    it('where several people read and nothing is mentioned, the lead decides: none ends the turn with nothing said', async () => {
      const { sam, conversation } = await world()
      lead.said = '{"answer": []}'
      await say(conversation.id, sam.id, 'Mia, what do you think?')
      const answering = await next(conversation.id)
      expect(answering?.kind).toBe('none')
      const turn = await prisma.inferenceTurn.findFirstOrThrow({ where: { conversationId: conversation.id } })
      expect(turn.state).toBe('COMPLETED')
      expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id, role: 'AGENT' } })).toBe(0)
    })

    it('the lead picks an agent; unsure, it asks in one line', async () => {
      const { sam, kernel, conversation } = await world()
      lead.said = `{"answer": ["${kernel.handle}"]}`
      await say(conversation.id, sam.id, 'Can someone check why checkout is slow?')
      expect(agentOf(await next(conversation.id))).toBe(kernel.id)
      lead.said = '{"ask": "Want me to look into that?"}'
      await say(conversation.id, sam.id, 'checkout feels slow lately')
      expect((await next(conversation.id))?.kind).toBe('none')
      const asked = await prisma.conversationMessage.findFirstOrThrow({ where: { conversationId: conversation.id, role: 'AGENT' } })
      expect(asked.agentId).toBe(kernel.id)
      expect(asked.sourcePlaces).toEqual([])
    })

    it('the lead unable to decide: the conversation’s own agent answers, as today', async () => {
      const { sam, kernel, conversation } = await world()
      lead.said = 'garbage'
      await say(conversation.id, sam.id, 'anyone?')
      expect(agentOf(await next(conversation.id))).toBe(kernel.id)
    })

    it('with “only when mentioned” on, an unmentioned message is not answered and the lead is not asked', async () => {
      const { sam, conversation } = await world()
      await prisma.conversation.update({ where: { id: conversation.id }, data: { agentsAnswerOnlyWhenMentioned: true } })
      const asked = lead.asked
      await say(conversation.id, sam.id, 'Can someone check why checkout is slow?')
      expect((await next(conversation.id))?.kind).toBe('none')
      expect(lead.asked).toBe(asked)
    })

    it('one person reading: their agent answers every message, as today, and the lead is not asked', async () => {
      const { sam, kernel, conversation } = await world({ people: 1 })
      const asked = lead.asked
      await say(conversation.id, sam.id, 'thanks')
      expect(agentOf(await next(conversation.id))).toBe(kernel.id)
      expect(lead.asked).toBe(asked)
    })

    it('files sent with no words go to the conversation’s own agent, as today, and the lead is not asked', async () => {
      const { sam, kernel, conversation } = await world()
      const asked = lead.asked
      await say(conversation.id, sam.id, '')
      expect(agentOf(await next(conversation.id))).toBe(kernel.id)
      expect(lead.asked).toBe(asked)
    })

    it('an agent still to answer is not run for a person who has left meanwhile', async () => {
      const { mia, kernel, scout, conversation } = await world()
      await prisma.conversationMember.create({ data: { conversationId: conversation.id, agentId: scout.id } })
      await say(conversation.id, mia.id, `@${kernel.handle} @${scout.handle} look at this`)
      expect(agentOf(await next(conversation.id))).toBe(kernel.id)
      await leave(conversation.id, mia.id)
      expect((await next(conversation.id))?.kind).toBe('none')
    })

    it('a conversation of people only: nothing answers, and no model is called', async () => {
      const { sam, conversation } = await world({ agents: 0 })
      const asked = lead.asked
      await say(conversation.id, sam.id, 'hello')
      // Set aside at the claim (members/leadTurns.ts): no turn is claimed at all, so nothing decides and nothing answers.
      expect(await next(conversation.id)).toBeNull()
      expect(lead.asked).toBe(asked)
    })
  })
})
