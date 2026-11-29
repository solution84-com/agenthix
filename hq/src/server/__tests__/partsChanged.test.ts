/**
 * A person whose access to a place, a project or a conversation changes is told at once, on their own sockets and
 * nowhere else, which conversations to read again (the unit's collaboration safeguards, section 5). The event carries
 * conversation ids only, each one the person already knows: the conversations they are in, and those whose room their
 * sockets just left. Nothing names the place, and nothing is narrowed to the conversations that used it.
 *
 * Mia is in c1 and c2, Sam in c1 and c3; Leo is in nothing. Only c1 uses Payments; that is never asked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const members = vi.hoisted(() => [
  { personId: 'mia', conversationId: 'c1' }, { personId: 'mia', conversationId: 'c2' },
  { personId: 'sam', conversationId: 'c1' }, { personId: 'sam', conversationId: 'c3' },
])
const reads = vi.hoisted(() => [] as string[])

vi.mock('wasp/server', () => ({
  HttpError: class extends Error {},
  prisma: new Proxy({}, {
    get: (_t, model: string) => new Proxy({}, {
      get: (_m, method: string) => {
        reads.push(`${model}.${method}`)
        if (model === 'conversationMember' && method === 'findMany') {
          return async ({ where }: { where: { personId: { in: string[] } } }) => members.filter(m => where.personId.in.includes(m.personId))
        }
        if (model === 'agentSession') return async () => null
        throw new Error(`unexpected read ${model}.${method}`)
      },
    }),
  }),
}))
vi.mock('../../conversations/voice/service', () => ({ endVoiceNoLongerAllowed: vi.fn(async () => {}) }))
vi.mock('../../conversations/voice/recapAccess', () => ({ forgetVoiceRecapsOf: vi.fn(async () => 0) }))
// Mia was removed from c2: she may read c1 only; Sam reads c1 and c3.
vi.mock('../../conversations/readingRule', () => ({
  requireConversationReader: vi.fn(async (id: string, userId: string) => {
    const may = members.some(m => m.personId === userId && m.conversationId === id && !(userId === 'mia' && id === 'c2'))
    if (!may) throw Object.assign(new Error('Conversation not found'), { statusCode: 404 })
  }),
}))
vi.mock('../../conversations/coordinator/entitledEmit', () => ({ recheckTurnAudiences: vi.fn(async () => {}) }))
vi.mock('../../conversations/work/stopping', () => ({ stopWorkNoLongerEntitled: vi.fn(async () => ({ stopped: [], failed: [] })) }))
vi.mock('../../branches/workspaceAccess', () => ({ reachWorkspace: vi.fn() }))

import { conversationRoomsLeft, tellPartsChanged } from '../partsChanged'
import { leaveRoomsNoLongerAllowed, type RoomSocket } from '../roomAccess'

type Sent = { room: string; event: string; payload: unknown }
let sent: Sent[]

function socket(id: string, userId: string, rooms: string[]): RoomSocket {
  const s = { id, data: { user: { id: userId } }, rooms: new Set([id, `person:${userId}`, ...rooms]), leave(room: string) { s.rooms.delete(room) }, disconnect() {} }
  return s
}

function serve(sockets: RoomSocket[] = []) {
  ;(globalThis as { __wasp_io__?: unknown }).__wasp_io__ = {
    to: (room: string) => ({ emit: (event: string, payload: unknown) => { sent.push({ room, event, payload }) } }),
    fetchSockets: async () => sockets,
  }
}

beforeEach(() => { sent = []; reads.length = 0; serve() })
afterEach(() => { delete (globalThis as { __wasp_io__?: unknown }).__wasp_io__ })

describe('telling a person their parts may have changed', () => {
  it('sends each named person, on their own room alone, the ids of every conversation they are in and nothing else', async () => {
    await tellPartsChanged(['mia'])
    expect(sent).toEqual([{ room: 'person:mia', event: 'conversations:partsChanged', payload: { conversationIds: ['c1', 'c2'] } }])
    expect(Object.keys(sent[0]!.payload as object)).toEqual(['conversationIds'])
    // Only member rows are read: nothing of a place, a channel or a record, so the ids cannot say which used what.
    expect(reads).toEqual(['conversationMember.findMany'])
  })

  it('sends nobody else anything: not the other members of their conversations, nor someone in none', async () => {
    await tellPartsChanged(['mia', 'leo'])
    expect(sent.map(s => s.room)).toEqual(['person:mia'])
  })

  it('adds the conversations whose room their sockets just left, and tells someone named by a left room only of that room', async () => {
    await tellPartsChanged(['mia'], new Map([['mia', new Set(['task-thread'])], ['ben', new Set(['c9'])]]))
    expect(sent).toEqual([
      { room: 'person:mia', event: 'conversations:partsChanged', payload: { conversationIds: ['c1', 'c2', 'task-thread'] } },
      { room: 'person:ben', event: 'conversations:partsChanged', payload: { conversationIds: ['c9'] } },
    ])
  })

  it('reads a conversation room from the rooms a socket left, and nothing else of them', () => {
    const left = ['s1 conversation:c2', 's1 task:t1', 's2 conversation:c3', 'gone conversation:c4']
    expect(conversationRoomsLeft(left, new Map([['s1', 'mia'], ['s2', 'sam']]))).toEqual(new Map([['mia', new Set(['c2'])], ['sam', new Set(['c3'])]]))
  })
})

describe('a change that ends access', () => {
  it('tells the person it names, with the conversation they were removed from; the others in it get nothing', async () => {
    const mia = socket('s-mia', 'mia', ['conversation:c1', 'conversation:c2'])
    const sam = socket('s-sam', 'sam', ['conversation:c1'])
    serve([mia, sam])
    // Her member row for c2 is gone after the change; her socket's room is how c2 is still named to her.
    members.splice(1, 1)
    try {
      await leaveRoomsNoLongerAllowed(['mia'])
    } finally {
      members.splice(1, 0, { personId: 'mia', conversationId: 'c2' })
    }
    expect(mia.rooms.has('conversation:c2')).toBe(false)
    expect(sent).toEqual([{ room: 'person:mia', event: 'conversations:partsChanged', payload: { conversationIds: ['c1', 'c2'] } }])
  })

  it('tells nobody anything on the sweep, when no socket left a conversation room', async () => {
    serve([socket('s-sam', 'sam', ['conversation:c1'])])
    await leaveRoomsNoLongerAllowed()
    expect(sent).toEqual([])
  })

  it('on the sweep, tells only the person whose socket left a conversation room, of that room alone', async () => {
    const mia = socket('s-mia', 'mia', ['conversation:c1', 'conversation:c2'])
    serve([mia, socket('s-sam', 'sam', ['conversation:c1'])])
    await leaveRoomsNoLongerAllowed()
    expect(sent).toEqual([{ room: 'person:mia', event: 'conversations:partsChanged', payload: { conversationIds: ['c2'] } }])
  })
})
