/**
 * A change of access or membership in the middle of a turn (collaboration security rule 20; safeguards, section 5):
 * whoever loses a place, or is taken out of the conversation, is streamed nothing more of the running turn and gets
 * no replay of it, while those still entitled go on receiving it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { state } = vi.hoisted(() => ({ state: { lost: new Set<string>() } }))
vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../../../projects/membership', () => ({ projectStanding: async () => 'none', entitledProjectsFilter: () => ({}) }))

import { emitToConversation, forgetTurnAudiences, mayReplayTurn, provideAudience, recheckTurnAudiences, type AudienceDeps } from '../entitledEmit'

const deps: AudienceDeps = {
  record: async () => null,
  maySee: async () => true,
  seesAll: async (_c, userId) => !state.lost.has(userId),
}

function room(people: string[]) {
  const got: Record<string, unknown[]> = {}
  const sockets = people.map(userId => ({ data: { user: { id: userId } }, emit: (_e: string, payload: unknown) => { (got[userId] ??= []).push(payload) } }))
  return { got, emitter: { to: () => ({ emit: () => {} }), in: () => ({ fetchSockets: async () => sockets }) } }
}

async function delta(emitter: ReturnType<typeof room>['emitter'], text: string) {
  emitToConversation(emitter, 'conversation:c1', 'c1', 'delta', text, { turn: 't1' })
  await new Promise(resolve => setTimeout(resolve, 0))
  await new Promise(resolve => setTimeout(resolve, 0))
}

beforeEach(() => {
  state.lost = new Set()
  forgetTurnAudiences()
  provideAudience({ audienceDeps: deps })
})

describe('a turn already streaming when someone loses access @SC-2288', () => {
  it('stops streaming to Mia once she loses a place, mid-turn, and keeps streaming to Sam', async () => {
    const { got, emitter } = room(['sam', 'mia'])
    await delta(emitter, 'first')
    expect(got).toEqual({ sam: ['first'], mia: ['first'] })

    state.lost.add('mia')
    await recheckTurnAudiences(['mia'])
    await delta(emitter, 'second')
    expect(got).toEqual({ sam: ['first', 'second'], mia: ['first'] })
    await expect(mayReplayTurn('c1', 't1', 'mia')).resolves.toBe(false)
    await expect(mayReplayTurn('c1', 't1', 'sam')).resolves.toBe(true)
  })

  it('with nobody named (the room sweep), asks everyone in each running turn again', async () => {
    const { got, emitter } = room(['sam', 'mia'])
    await delta(emitter, 'first')
    state.lost.add('sam')
    await recheckTurnAudiences()
    await delta(emitter, 'second')
    expect(got).toEqual({ sam: ['first'], mia: ['first', 'second'] })
  })

  it('takes someone removed from the conversation out of its running turn, even if they could still see all of it', async () => {
    const { got, emitter } = room(['sam', 'mia'])
    await delta(emitter, 'first')
    await recheckTurnAudiences(['mia'], { conversationId: 'c1', userIds: ['mia'] })
    await delta(emitter, 'second')
    expect(got.mia).toEqual(['first'])
    await expect(mayReplayTurn('c1', 't1', 'mia')).resolves.toBe(false)
  })

  it('a check that cannot answer takes them out of the stream', async () => {
    const { got, emitter } = room(['sam', 'mia'])
    await delta(emitter, 'first')
    provideAudience({ audienceDeps: { ...deps, seesAll: async (_c, u) => { if (u === 'mia') throw new Error('db down'); return true } } })
    await recheckTurnAudiences(['mia'])
    await delta(emitter, 'second')
    expect(got).toEqual({ sam: ['first', 'second'], mia: ['first'] })
  })
})
