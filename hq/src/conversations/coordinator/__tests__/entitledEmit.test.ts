/**
 * Who in a conversation's socket room is sent an event (collaboration security rules 2, 10 and 20): a written
 * record's event only to those who may see the record, a running turn's only to those it hid nothing from when it
 * began. Never the whole room at once.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../../../projects/membership', () => ({ projectStanding: async () => 'none', entitledProjectsFilter: () => ({}) }))

import { emitToConversation, entitledAmong, forgetTurnAudiences, mayReplayTurn, provideAudience, type AudienceDeps } from '../entitledEmit'

const PAYMENTS = 'project:payments'

function deps(over: Partial<AudienceDeps> = {}): AudienceDeps {
  return {
    record: async () => ({ sourcePlaces: [PAYMENTS] }),
    maySee: async (_c, _record, userId) => userId === 'sam',
    seesAll: async (_c, userId) => userId === 'sam',
    ...over,
  }
}

beforeEach(() => {
  forgetTurnAudiences()
  provideAudience({ audienceDeps: deps() })
})

describe('who an event is for @SC-2288', () => {
  it("sends a record's event only to those who may see the record", async () => {
    await expect(entitledAmong('c1', { message: 'm1' }, ['sam', 'mia'], deps())).resolves.toEqual(new Set(['sam']))
    await expect(entitledAmong('c1', { operation: 'o1' }, ['sam', 'mia'], deps())).resolves.toEqual(new Set(['sam']))
    await expect(entitledAmong('c1', { artefact: 'a1' }, ['mia'], deps())).resolves.toEqual(new Set())
  })

  it('sends nothing about a record that cannot be found', async () => {
    await expect(entitledAmong('c1', { message: 'gone' }, ['sam', 'mia'], deps({ record: async () => null }))).resolves.toEqual(new Set())
  })

  it("streams a running turn only to those the conversation hid nothing from when it began", async () => {
    await expect(entitledAmong('c1', { turn: 't1' }, ['sam', 'mia'], deps())).resolves.toEqual(new Set(['sam']))
  })

  it('gives someone who joins during the turn none of it, even if they could now see everything', async () => {
    const d = deps()
    await entitledAmong('c1', { turn: 't1' }, ['sam'], d)
    const later = deps({ seesAll: async () => true })
    await expect(entitledAmong('c1', { turn: 't1' }, ['sam', 'leo'], later)).resolves.toEqual(new Set(['sam']))
  })

  it('sends an event that carries nothing to everyone present', async () => {
    await expect(entitledAmong('c1', 'open', ['sam', 'mia'], deps())).resolves.toEqual(new Set(['sam', 'mia']))
  })
})

describe('replaying a running turn to a socket that joins', () => {
  it('is only for someone the turn was already streaming to', async () => {
    await expect(mayReplayTurn('c1', 't1', 'sam')).resolves.toBe(false)
    await entitledAmong('c1', { turn: 't1' }, ['sam', 'mia'], deps())
    await expect(mayReplayTurn('c1', 't1', 'sam')).resolves.toBe(true)
    await expect(mayReplayTurn('c1', 't1', 'mia')).resolves.toBe(false)
  })
})

describe('sending to the room', () => {
  function room() {
    const sent: unknown[][] = []
    return { sent, emitter: { to: (name: string) => ({ emit: (event: string, payload: unknown) => { sent.push([name, event, payload]) } }) } }
  }

  const socket = (got: unknown[][], userId: string) => ({ data: { user: { id: userId } }, emit: (_event: string, payload: unknown) => { got.push([userId, payload]) } })

  it('sends nothing, rather than everything, through an emitter that cannot name its sockets', async () => {
    const { sent, emitter } = room()
    emitToConversation(emitter, 'conversation:c1', 'c1', 'conversation:message', { n: 1 }, { message: 'm1' })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(sent).toEqual([])
  })

  it('sends an open event only to the sockets in the room, each on its own', async () => {
    const got: string[] = []
    const one = (userId: string) => ({ data: { user: { id: userId } }, emit: () => { got.push(userId) } })
    const emitter = { to: () => ({ emit: () => { got.push('whole room') } }), in: () => ({ fetchSockets: async () => [one('sam'), one('mia')] }) }
    emitToConversation(emitter, 'conversation:c1', 'c1', 'conversation:summarise', {}, 'open')
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(got).toEqual(['sam', 'mia'])
  })

  it("sends a record's events only to the sockets of those who may see it, in the order given, never to the whole room", async () => {
    const got: unknown[][] = []
    const emitter = { to: () => ({ emit: () => { got.push(['whole room']) } }), in: () => ({ fetchSockets: async () => [socket(got, 'sam'), socket(got, 'mia')] }) }
    emitToConversation(emitter, 'conversation:c1', 'c1', 'conversation:message', { n: 1 }, { message: 'm1' })
    emitToConversation(emitter, 'conversation:c1', 'c1', 'conversation:message', { n: 2 }, { message: 'm2' })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(got).toEqual([['sam', { n: 1 }], ['sam', { n: 2 }]])
  })

  it('sends nothing when nothing says how an event is decided', async () => {
    provideAudience(null)
    const got: unknown[][] = []
    const emitter = { to: () => ({ emit: () => { got.push(['whole room']) } }), in: () => ({ fetchSockets: async () => [socket(got, 'sam')] }) }
    emitToConversation(emitter, 'conversation:c1', 'c1', 'conversation:message', { n: 1 }, { message: 'm1' })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(got).toEqual([])
  })
})
