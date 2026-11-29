/**
 * Who a task thread's running reply streams to (the unit's collaboration safeguards, section 5): its project's readers
 * from whom the thread hides nothing, decided when the turn starts, whether or not their screen had joined the room by
 * then; never whoever happens to be in the room. A new thread's screen joins after the turn's first event, and a
 * project member may open it mid-turn: both are streamed to, and replayed to. Someone in the room who does not read the
 * task's project is sent nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  home: 'TASK' as string,
  readers: ['sam', 'mia', 'vic'] as string[],
  hidden: new Set<string>(),
}))
vi.mock('wasp/server', () => ({
  prisma: {
    conversation: { findUnique: async () => ({ id: 'thread', home: h.home }) },
    conversationMessage: { findFirst: async () => ({ channelId: null }) },
  },
  HttpError: class extends Error {},
}))
vi.mock('../../../comments/readers', () => ({ partReaderDeps: { readers: async () => [...h.readers] } }))
vi.mock('../../members/reading', async importOriginal => ({
  ...(await importOriginal<object>()),
  viewerFilter: async (_c: string, userId: string) => ({ hiddenPlaces: h.hidden.has(userId) ? ['project:payments'] : [] }),
}))
vi.mock('../../store/timelineEvents', () => ({ shownAs: async () => null }))

import { emitToConversation, entitledAmong, forgetTurnAudiences, mayReplayTurn, provideAudience } from '../entitledEmit'
import { audienceDeps } from '../entitledAudience'

function room(people: string[]) {
  const got: Record<string, unknown[]> = {}
  const sockets = people.map(userId => ({ data: { user: { id: userId } }, emit: (_e: string, payload: unknown) => { (got[userId] ??= []).push(payload) } }))
  return { got, emitter: { to: () => ({ emit: () => { (got['whole room'] ??= []).push('x') } }), in: () => ({ fetchSockets: async () => sockets }) } }
}

async function delta(emitter: ReturnType<typeof room>['emitter'], text: string) {
  emitToConversation(emitter, 'conversation:thread', 'thread', 'delta', text, { turn: 't1' })
  await new Promise(resolve => setTimeout(resolve, 0))
  await new Promise(resolve => setTimeout(resolve, 0))
}

beforeEach(() => {
  h.home = 'TASK'
  h.readers = ['sam', 'mia', 'vic']
  h.hidden = new Set()
  forgetTurnAudiences()
  provideAudience({ audienceDeps })
})
afterEach(() => forgetTurnAudiences())

describe("a task thread's running reply @SC-2288", () => {
  it('streams to its starter, whose screen joined the room after the turn\'s first event, and is replayed to them', async () => {
    expect([...(await entitledAmong('thread', { turn: 't1' }, [], audienceDeps))]).toEqual([])
    expect([...(await entitledAmong('thread', { turn: 't1' }, ['sam'], audienceDeps))]).toEqual(['sam'])
    await expect(mayReplayTurn('thread', 't1', 'sam')).resolves.toBe(true)
  })

  it('streams to a project member who opens the thread mid-turn, and is replayed to them', async () => {
    const first = room(['sam'])
    await delta(first.emitter, 'one')
    const later = room(['sam', 'mia'])
    await delta(later.emitter, 'two')
    expect(later.got).toEqual({ sam: ['two'], mia: ['two'] })
    await expect(mayReplayTurn('thread', 't1', 'mia')).resolves.toBe(true)
  })

  it("sends nothing, and replays nothing, to a socket in the room that does not read the task's project", async () => {
    const { got, emitter } = room(['sam', 'leo'])
    await delta(emitter, 'one')
    expect(got).toEqual({ sam: ['one'] })
    await expect(mayReplayTurn('thread', 't1', 'leo')).resolves.toBe(false)
  })

  it('sends nothing to a project reader from whom the thread hides a place', async () => {
    h.hidden = new Set(['vic'])
    const { got, emitter } = room(['sam', 'vic'])
    await delta(emitter, 'one')
    expect(got).toEqual({ sam: ['one'] })
    await expect(mayReplayTurn('thread', 't1', 'vic')).resolves.toBe(false)
  })

  it('is decided when the turn starts: someone who becomes a reader later gets none of it', async () => {
    await entitledAmong('thread', { turn: 't1' }, [], audienceDeps)
    h.readers = [...h.readers, 'leo']
    expect([...(await entitledAmong('thread', { turn: 't1' }, ['leo'], audienceDeps))]).toEqual([])
  })
})
