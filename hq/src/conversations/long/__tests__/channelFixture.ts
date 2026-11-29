/**
 * The conversation the channel compaction tests share (not a test file): Sam and Mia in a Storefront conversation,
 * Sam alone able to access Payments, with a Payments channel and each person's Private channel; and a compactor whose
 * summariser answers without any model.
 */
import { vi } from 'vitest'
import { prisma } from '../../../test/db'
import { addMember, createConversation, createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'
import type { LeadRequest, ModelAdapter, ResolvedAccess } from '../../contract'
import { appendMessage } from '../../store/messages'
import { createCompactor } from '../compactor'
import { createLedger } from '../ledger'

export const access: ResolvedAccess = { providerId: 'p-ant', providerName: 'Anthropic', provider: 'anthropic', model: 'tiny-test-model', apiKey: 'sk-test-fake' }
const WINDOW = 1_000
const LONG = 'x'.repeat(200)

export function setup() {
  const requests: Omit<LeadRequest, 'tools'>[] = []
  const model: ModelAdapter = {
    stream: () => { throw new Error('not used') },
    async complete(request) {
      requests.push(request)
      return { text: JSON.stringify({ brief: `Brief ${requests.length}`, summary: `Summary ${requests.length}` }), usage: { inputTokens: 5, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 } }
    },
  }
  const compactor = createCompactor({ model, ledger: createLedger(), events: { message: vi.fn() }, contextWindowOf: () => WINDOW })
  const sent = (n: number) => JSON.stringify([requests[n]!.system, requests[n]!.messages])
  return { compactor, requests, sent }
}

/** Sam and Mia in a Storefront conversation; Sam alone can access Payments. Each part has words of its own. */
export async function sharedConversation() {
  const [sam, mia] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const [storefront, payments] = await Promise.all([createProject({ name: 'Storefront' }), createProject({ name: 'Payments' })])
  await Promise.all([joinProjectAs(storefront.id, sam.id), joinProjectAs(storefront.id, mia.id), joinProjectAs(payments.id, sam.id)])
  const conversation = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id, talkingModel: access.model, talkingProviderId: access.providerId })
  await addMember(conversation.id, mia.id)
  const [pay, samOwn, miaOwn] = await Promise.all([
    prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: `project:${payments.id}` } }),
    prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: `person:${sam.id}` } }),
    prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: `person:${mia.id}` } }),
  ])
  const say = async (channelId: string | null, words: string, pairs: number, alsoFrom: string[] = []) => {
    for (let i = 0; i < pairs; i++) {
      const turnId = `${words}-${i}`
      await appendMessage({ conversationId: conversation.id, role: 'PERSON', kind: 'TEXT', authorId: sam.id, turnId, body: { text: `${words} question ${i} ${LONG}` }, ...(channelId && { channelId }) })
      await appendMessage({ conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', turnId, alsoFrom, body: { text: `${words} answer ${i} ${LONG}` }, ...(channelId && { channelId }) })
    }
  }
  return { sam, mia, storefront, payments, conversation, pay, samOwn, miaOwn, say }
}

/** A turn that ended having sent `contextTokens`, answering a message of the part `channelId` (null: the main conversation). */
export async function endedTurnIn(conversationId: string, channelId: string | null, contextTokens: number, authorId: string) {
  const turn = await prisma.inferenceTurn.create({ data: { conversationId, trigger: 'MESSAGE', state: 'COMPLETED', contextTokens, endedAt: new Date() } })
  await appendMessage({ conversationId, role: 'PERSON', kind: 'TEXT', authorId, turnId: turn.id, body: { text: 'measured' }, ...(channelId && { channelId }) })
  return turn
}
