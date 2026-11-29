/**
 * Who a running turn streams to (the unit's collaboration safeguards, section 5; security rule 20): the people
 * entitled to its part when it started, whether or not their screen had joined the room yet. A new conversation's
 * thread joins its room after the turn's first event; its one person must still be streamed to, and replayed to.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { entitledAmong, forgetTurnAudiences, mayReplayTurn, provideAudience, recheckTurnAudiences, type AudienceDeps } from '../entitledEmit'
import { audienceDeps } from '../entitledAudience'

const deps = (starting: AudienceDeps['startingAudience']): AudienceDeps => ({
  record: async () => null,
  maySee: async () => true,
  seesAll: async () => true,
  startingAudience: starting,
})

beforeEach(() => forgetTurnAudiences())
// The process is shared with other test files: the room decides from hq's records again.
afterEach(() => {
  forgetTurnAudiences()
  provideAudience({ audienceDeps })
})

describe('a turn\'s audience @SC-2284', () => {
  it('streams to the conversation\'s one person though their screen joined the room after the turn\'s first event', async () => {
    const d = deps(async () => new Set(['sam']))
    // The turn's first event: nobody is in the room yet.
    expect([...(await entitledAmong('conv', { turn: 't1' }, [], d))]).toEqual([])
    // Their screen has joined: the deltas reach it, and so does what was streamed before.
    expect([...(await entitledAmong('conv', { turn: 't1' }, ['sam'], d))]).toEqual(['sam'])
    provideAudience({ audienceDeps: d })
    expect(await mayReplayTurn('conv', 't1', 'sam')).toBe(true)
  })

  it('is fixed when the turn starts: someone entitled only later gets no delta and no replay of it', async () => {
    let readers = ['sam']
    const d = deps(async () => new Set(readers))
    await entitledAmong('conv', { turn: 't2' }, ['sam'], d)
    readers = ['sam', 'leo']
    expect([...(await entitledAmong('conv', { turn: 't2' }, ['sam', 'leo'], d))]).toEqual(['sam'])
    provideAudience({ audienceDeps: d })
    expect(await mayReplayTurn('conv', 't2', 'leo')).toBe(false)
  })

  it('a channel\'s turn streams only to that channel\'s readers, whoever is in the room', async () => {
    const d = deps(async () => new Set(['sam']))
    expect([...(await entitledAmong('conv', { turn: 't3' }, ['sam', 'mia'], d))]).toEqual(['sam'])
  })

  it('where no part is cut (a task\'s conversation) it is those present at the start whom nothing is hidden from, as before', async () => {
    const d: AudienceDeps = { ...deps(async () => null), seesAll: async (_c, userId) => userId !== 'mia' }
    expect([...(await entitledAmong('conv', { turn: 't4' }, ['sam', 'mia'], d))]).toEqual(['sam'])
    expect([...(await entitledAmong('conv', { turn: 't4' }, ['sam', 'mia', 'leo'], d))]).toEqual(['sam'])
  })
})

describe('a turn\'s audience, asked again after a change of membership or access', () => {
  const live = (d: AudienceDeps) => { provideAudience({ audienceDeps: d }) }

  it('a member from whom the conversation hides another place keeps a main turn\'s stream: they still read its part', async () => {
    // Mia cannot access Payments, so the conversation hides something from her; she still reads the main conversation.
    const d: AudienceDeps = { ...deps(async () => new Set(['sam', 'mia'])), seesAll: async (_c, userId) => userId !== 'mia' }
    live(d)
    await entitledAmong('conv', { turn: 't5' }, ['sam', 'mia'], d)
    await recheckTurnAudiences(['mia'], undefined, d)
    await recheckTurnAudiences(undefined, undefined, d)
    expect([...(await entitledAmong('conv', { turn: 't5' }, ['sam', 'mia'], d))].sort()).toEqual(['mia', 'sam'])
    expect(await mayReplayTurn('conv', 't5', 'mia')).toBe(true)
  })

  it('a member who loses the channel\'s place mid-turn loses that channel turn\'s stream at the recheck, and gets no replay', async () => {
    let readers = ['sam', 'ana']
    const d = deps(async () => new Set(readers))
    live(d)
    await entitledAmong('conv', { turn: 't6' }, ['sam', 'ana'], d)
    readers = ['sam']
    await recheckTurnAudiences(['ana'], undefined, d)
    expect([...(await entitledAmong('conv', { turn: 't6' }, ['sam', 'ana'], d))]).toEqual(['sam'])
    expect(await mayReplayTurn('conv', 't6', 'ana')).toBe(false)
    expect(await mayReplayTurn('conv', 't6', 'sam')).toBe(true)
  })

  it('never adds anyone: someone who reads the part only now stays out of a turn that began without them', async () => {
    let readers = ['sam']
    const d = deps(async () => new Set(readers))
    await entitledAmong('conv', { turn: 't7' }, ['sam'], d)
    readers = ['sam', 'leo']
    await recheckTurnAudiences(undefined, undefined, d)
    expect([...(await entitledAmong('conv', { turn: 't7' }, ['sam', 'leo'], d))]).toEqual(['sam'])
  })

  it('takes out someone whose reading cannot be asked: they lose the stream, never the reply', async () => {
    let fail = false
    const d = deps(async () => { if (fail) throw new Error('database away'); return new Set(['sam']) })
    await entitledAmong('conv', { turn: 't8' }, ['sam'], d)
    fail = true
    await recheckTurnAudiences(undefined, undefined, d)
    expect([...(await entitledAmong('conv', { turn: 't8' }, ['sam'], d))]).toEqual([])
  })
})
