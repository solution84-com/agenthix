/**
 * Typed messages from several people (collaboration safeguards, section 8), against the real test database: a person
 * whose setting for a busy conversation is Interrupt stops a running reply only when it is for them, and so does their
 * Send now; otherwise their message waits its turn. Turns themselves are not run here: scheduling is replaced.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createConversation, createUserWithRole } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../scheduler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../scheduler')>()),
  scheduleConversation: vi.fn(),
}))

import { sendConversationMessage } from '../../sendMessage'
import { NOT_YOUR_REPLY, sendWaitingConversationMessageNow } from '../../waitingMessages'

const ctx = (user: { id: string }) => ({ user })
let n = 0
const send = (user: { id: string }, conversationId: string) =>
  sendConversationMessage({ conversationId, clientMessageId: `i-${n++}`, text: 'and the tests' }, ctx(user))

async function samAndMia() {
  const sam = await createUserWithRole('MEMBER')
  const mia = await createUserWithRole('MEMBER')
  const conversation = await createConversation({ openedById: sam.id })
  await prisma.conversationMember.create({ data: { conversationId: conversation.id, personId: mia.id, role: 'MEMBER', addedById: sam.id } })
  for (const p of [sam, mia]) await prisma.userSettings.update({ where: { userId: p.id }, data: { busyConversationMode: 'INTERRUPT' } })
  return { sam, mia, conversation }
}

async function replyFor(conversationId: string, actingUserId: string | null, trigger: 'MESSAGE' | 'REPORT' = 'MESSAGE') {
  const turn = await prisma.inferenceTurn.create({ data: { conversationId, trigger, state: 'RUNNING', actingUserId } })
  await prisma.conversation.update({ where: { id: conversationId }, data: { activeTurnId: turn.id, activeTurnLeaseUntil: new Date(Date.now() + 30_000) } })
  return turn
}

const stateOf = async (turnId: string) => (await prisma.inferenceTurn.findUniqueOrThrow({ where: { id: turnId } })).state

describe('Interrupt, with two people in the conversation', () => {
  it("Mia's Interrupt does not stop Sam's reply: her message waits its turn", async () => {
    const { sam, mia, conversation } = await samAndMia()
    const turn = await replyFor(conversation.id, sam.id)
    const result = await send(mia, conversation.id)
    expect(result.queued).toBe(true)
    expect(await stateOf(turn.id)).toBe('RUNNING')
  })

  it("Sam's own Interrupt stops Sam's reply", async () => {
    const { sam, conversation } = await samAndMia()
    const turn = await replyFor(conversation.id, sam.id)
    await send(sam, conversation.id)
    expect(await stateOf(turn.id)).toBe('CANCELLED')
  })

  it('a report, which is for no one, is not stopped by either of them', async () => {
    const { sam, mia, conversation } = await samAndMia()
    const turn = await replyFor(conversation.id, null, 'REPORT')
    await send(sam, conversation.id)
    await send(mia, conversation.id)
    expect(await stateOf(turn.id)).toBe('RUNNING')
  })
})

describe('Send now, with two people in the conversation', () => {
  it("Mia's does not stop Sam's reply, and says why; Sam's does", async () => {
    const { sam, mia, conversation } = await samAndMia()
    const turn = await replyFor(conversation.id, sam.id)
    await prisma.userSettings.update({ where: { userId: mia.id }, data: { busyConversationMode: 'WAIT' } })
    const { messageId } = await send(mia, conversation.id)
    await expect(sendWaitingConversationMessageNow({ conversationId: conversation.id, messageId }, ctx(mia)))
      .rejects.toMatchObject({ statusCode: 409, message: NOT_YOUR_REPLY })
    expect(await stateOf(turn.id)).toBe('RUNNING')
    await sendWaitingConversationMessageNow({ conversationId: conversation.id, messageId }, ctx(sam))
    expect(await stateOf(turn.id)).toBe('CANCELLED')
  })
})

describe('Interrupt, alone in the conversation', () => {
  it('stops a report as before', async () => {
    const sam = await createUserWithRole('MEMBER')
    const conversation = await createConversation({ openedById: sam.id })
    await prisma.userSettings.update({ where: { userId: sam.id }, data: { busyConversationMode: 'INTERRUPT' } })
    const turn = await replyFor(conversation.id, null, 'REPORT')
    await send(sam, conversation.id)
    expect(await stateOf(turn.id)).toBe('CANCELLED')
  })
})
