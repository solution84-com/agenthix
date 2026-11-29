/**
 * A channel's own compaction against the real test database (the unit's collaboration spec, section 6; security rules
 * 4, 10 and 15): each part is due on its own turns, folds only its own messages and numbers into segments of its own,
 * and a segment reaches only the part it folds, read only by people who can read everything folded into it. Sam and
 * Mia share a Storefront conversation; only Sam can access Payments, whose work is in its channel.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { addMember, createUserWithRole, joinProjectAs } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { access, endedTurnIn, setup, sharedConversation } from './channelFixture'
import { partFilter } from '../../members/parts'
import { readSegments } from '../segments'
import { segmentsForPart } from '../partSegments'
import { CHANNEL_NOT_FOUND, getConversationSegment, summariseNow } from '../segmentOperations'
import { zoomTools } from '../zoom'

describe("a part's compaction is due on its own turns @SC-2284", () => {
  it("is due for a channel on its own turn's context, and the main conversation's marks do not move with it", async () => {
    const { compactor } = setup()
    const { conversation, pay, sam } = await sharedConversation()
    await endedTurnIn(conversation.id, pay.id, 750, sam.id)
    expect(await compactor.due(conversation.id, access.model, pay.id)).toBe(true)
    expect(await compactor.due(conversation.id, access.model)).toBe(false)

    await endedTurnIn(conversation.id, null, 100, sam.id)
    await endedTurnIn(conversation.id, pay.id, 100, sam.id)
    expect(await compactor.due(conversation.id, access.model, pay.id)).toBe(false)
    await endedTurnIn(conversation.id, null, 750, sam.id)
    expect(await compactor.due(conversation.id, access.model)).toBe(true)
    expect(await compactor.due(conversation.id, access.model, pay.id)).toBe(false)
  })

  it('is measured after the part\'s own latest fold, not another part\'s', async () => {
    const { compactor } = setup()
    const { conversation, pay, sam, say } = await sharedConversation()
    await say(pay.id, 'Pay', 10)
    await endedTurnIn(conversation.id, pay.id, 750, sam.id)
    expect(await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id })).not.toBeNull()
    expect(await compactor.due(conversation.id, access.model, pay.id)).toBe(false)
    // A main turn measures the main conversation, whatever the channel folded.
    await endedTurnIn(conversation.id, null, 750, sam.id)
    expect(await compactor.due(conversation.id, access.model)).toBe(true)
  })
})

describe("a channel's fold", () => {
  it("folds only that channel's messages and numbers, given nothing of the main conversation or another channel", async () => {
    const { compactor, requests, sent } = setup()
    const { conversation, pay, samOwn, payments, say } = await sharedConversation()
    await say(null, 'Main', 10)
    await say(samOwn.id, 'Private', 10)
    await say(pay.id, 'Pay', 10)

    const done = (await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id }))!
    expect(done).not.toBeNull()
    const segment = await prisma.conversationSegment.findUniqueOrThrow({ where: { id: done.segmentId } })
    expect(segment).toMatchObject({ channelId: pay.id, firstSeq: 1 })
    expect(segment.sourcePlaces).toEqual([`project:${payments.id}`])
    // Its marker is in the channel, numbered as the channel's own, after the channel's 20 messages.
    const marker = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: done.message.id } })
    expect(marker).toMatchObject({ channelId: pay.id, kind: 'SUMMARISED' })
    expect(marker.seq).toBe(21)
    expect(await prisma.conversationSegment.count({ where: { conversationId: conversation.id, channelId: null } })).toBe(0)

    expect(requests).toHaveLength(1)
    expect(sent(0)).toContain('Pay question 0')
    expect(sent(0)).not.toContain('Main question')
    expect(sent(0)).not.toContain('Private question')
  })

  it("gives the next fold of the channel only the channel's own earlier segments", async () => {
    const { compactor, sent } = setup()
    const { conversation, pay, say } = await sharedConversation()
    await say(null, 'Main', 10)
    await compactor.compact(conversation.id, access, 'marks')
    await say(pay.id, 'Pay', 10)
    await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id })
    await say(pay.id, 'Later', 10)
    await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id })
    // Main's summary was Summary 1, the channel's first Summary 2: the third call is given the second, never the first.
    expect(sent(2)).toContain('Summary 2')
    expect(sent(2)).not.toContain('Summary 1')
  })

  it("folds nothing for a channel of another conversation", async () => {
    const { compactor } = setup()
    const { pay, say } = await sharedConversation()
    await say(pay.id, 'Pay', 10)
    const other = await sharedConversation()
    expect(await compactor.compact(other.conversation.id, access, 'marks', { channelId: pay.id })).toBeNull()
  })
})

describe("who is given a channel's segment", () => {
  it("never a main-conversation turn or another channel's; a Private channel's only its person", async () => {
    const { compactor } = setup()
    const { conversation, pay, samOwn, miaOwn, sam, mia, say } = await sharedConversation()
    await say(samOwn.id, 'Private', 10)
    const done = (await compactor.compact(conversation.id, access, 'marks', { channelId: samOwn.id }))!
    const stored = await readSegments(conversation.id)
    const givenTo = async (channelId: string | null) => (await segmentsForPart(conversation, stored, await partFilter(conversation, channelId))).map(s => s.id)

    expect(await givenTo(samOwn.id)).toEqual([done.segmentId])
    expect(await givenTo(null)).toEqual([])
    expect(await givenTo(pay.id)).toEqual([])
    expect(await givenTo(miaOwn.id)).toEqual([])

    const open = (userId: string) => getConversationSegment({ conversationId: conversation.id, segmentId: done.segmentId }, { user: { id: userId } })
    await expect(open(sam.id)).resolves.toMatchObject({ id: done.segmentId })
    await expect(open(mia.id)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('not someone who joins the channel without access to everything folded into it', async () => {
    const { compactor } = setup()
    const { conversation, pay, sam, payments, storefront, say } = await sharedConversation()
    // The channel's answers drew on Storefront too; Sam, its one reader then, could access both.
    await say(pay.id, 'Pay', 10, [`project:${storefront.id}`])
    const done = (await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id }))!
    const leo = await createUserWithRole('MEMBER')
    await joinProjectAs(payments.id, leo.id)
    await addMember(conversation.id, leo.id)

    const part = await partFilter(conversation, pay.id)
    expect([...part.readers].sort()).toEqual([sam.id, leo.id].sort())
    expect(await segmentsForPart(conversation, await readSegments(conversation.id), part)).toEqual([])
    await expect(getConversationSegment({ conversationId: conversation.id, segmentId: done.segmentId }, { user: { id: leo.id } })).rejects.toMatchObject({ statusCode: 404 })
    await expect(getConversationSegment({ conversationId: conversation.id, segmentId: done.segmentId }, { user: { id: sam.id } })).resolves.toMatchObject({ id: done.segmentId })
  })

  it("reads back a channel segment's exact words from the channel, not the main conversation's same numbers", async () => {
    const { compactor } = setup()
    const { conversation, pay, sam, say } = await sharedConversation()
    await say(null, 'Main', 10)
    await say(pay.id, 'Pay', 10)
    const done = (await compactor.compact(conversation.id, access, 'marks', { channelId: pay.id }))!
    const messages = zoomTools.find(t => t.name === 'messages')!
    const capability = { conversationId: conversation.id, channelId: pay.id, turnId: 'zoom-turn', agentId: conversation.agentId, actingUserId: sam.id, trigger: 'MESSAGE', expiresAt: Date.now() + 60_000 }
    const outcome = await messages.run(capability as never, { segment: done.segmentId }, { signal: new AbortController().signal })
    expect(outcome.status).toBe('done')
    const words = JSON.stringify(outcome)
    expect(words).toContain('Pay question 0')
    expect(words).not.toContain('Main question')
    // From the main conversation, the channel's segment is not there to read.
    const fromMain = await messages.run({ ...capability, channelId: null } as never, { segment: done.segmentId }, { signal: new AbortController().signal })
    expect(fromMain.status).toBe('refused')
  })
})

describe('Summarise now for a part', () => {
  const deps = (compactor: ReturnType<typeof setup>['compactor']) => ({
    compactor,
    resolveAccess: vi.fn(async () => ({ access, problem: null, offer: null })),
    schedule: vi.fn(),
    events: { summarise: vi.fn() },
  })

  it("folds only the channel, and tells its progress only to the channel's readers", async () => {
    const { compactor } = setup()
    const { conversation, pay, sam, say } = await sharedConversation()
    await say(null, 'Main', 4)
    await say(pay.id, 'Pay', 4)
    await endedTurnIn(conversation.id, null, 0, sam.id)
    const d = deps(compactor)
    const { finished } = await summariseNow(conversation.id, sam.id, d, pay.id)
    await finished
    expect(await prisma.conversationSegment.count({ where: { conversationId: conversation.id, channelId: pay.id } })).toBe(1)
    expect(await prisma.conversationSegment.count({ where: { conversationId: conversation.id, channelId: null } })).toBe(0)
    expect(d.events.summarise.mock.calls.map(([e, channel]) => [e.state, channel])).toEqual([['started', pay.id], ['ended', pay.id]])
  })

  it("is not found for a channel the person cannot read, another person's Private channel, or another conversation's", async () => {
    const { compactor } = setup()
    const { conversation, pay, samOwn, mia, sam, say } = await sharedConversation()
    await say(pay.id, 'Pay', 4)
    await endedTurnIn(conversation.id, null, 0, sam.id)
    const other = await sharedConversation()
    const d = deps(compactor)
    await expect(summariseNow(conversation.id, mia.id, d, pay.id)).rejects.toMatchObject({ statusCode: 404, message: CHANNEL_NOT_FOUND })
    await expect(summariseNow(conversation.id, mia.id, d, samOwn.id)).rejects.toMatchObject({ statusCode: 404, message: CHANNEL_NOT_FOUND })
    await expect(summariseNow(conversation.id, sam.id, d, other.pay.id)).rejects.toMatchObject({ statusCode: 404, message: CHANNEL_NOT_FOUND })
    expect(d.events.summarise).not.toHaveBeenCalled()
    expect(await prisma.conversationSegment.count({ where: { conversationId: conversation.id } })).toBe(0)
  })
})
