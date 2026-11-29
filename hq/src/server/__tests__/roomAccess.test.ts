/**
 * A socket that joined a room while its person could read it leaves the room once they cannot, rather than keep
 * receiving what it carries (session, task, board, conversation and workspace rooms alike). The rules themselves,
 * against the real database, are socketRooms.integration.test.ts.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../../conversations/voice/service', () => ({ endVoiceNoLongerAllowed: vi.fn(async () => {}) }))
vi.mock('../../conversations/voice/recapAccess', () => ({ forgetVoiceRecapsOf: vi.fn(async () => 0) }))
vi.mock('../../conversations/readingRule', () => ({ requireConversationReader: vi.fn() }))
vi.mock('../../conversations/coordinator/entitledEmit', () => ({ recheckTurnAudiences: vi.fn(async () => {}) }))
vi.mock('../../conversations/work/stopping', () => ({ stopWorkNoLongerEntitled: vi.fn(async () => ({ stopped: [], failed: [] })) }))
vi.mock('../../branches/workspaceAccess', () => ({ reachWorkspace: vi.fn() }))

import { revalidateSockets, disconnectPerson, leaveRoomsNoLongerAllowed, type RoomChecks, type RoomSocket } from '../roomAccess'
import { endVoiceNoLongerAllowed } from '../../conversations/voice/service'
import { forgetVoiceRecapsOf } from '../../conversations/voice/recapAccess'
import { recheckTurnAudiences } from '../../conversations/coordinator/entitledEmit'
import { stopWorkNoLongerEntitled } from '../../conversations/work/stopping'

function socket(id: string, userId: string | undefined, rooms: string[]): RoomSocket & { disconnected: boolean } {
  const s = {
    id,
    data: userId ? { user: { id: userId } } : {},
    rooms: new Set([id, ...rooms]),
    disconnected: false,
    leave(room: string) { s.rooms.delete(room) },
    disconnect() { s.disconnected = true },
  }
  return s
}

/** Ana may read task t1 and conversation c1; nobody may read anything else; the board check cannot answer. */
const rules: RoomChecks = [
  ['task:', async (id, userId) => userId === 'ana' && id === 't1'],
  ['session:', async () => false],
  ['conversation:', async (id, userId) => userId === 'ana' && id === 'c1'],
  ['board:', async () => { throw new Error('database down') }],
]

describe('checking the rooms a socket has already joined @SC-2288', () => {
  it('takes it out of every room its person may no longer read, and leaves the rest', async () => {
    const ana = socket('s1', 'ana', ['task:t1', 'task:t2', 'session:x', 'conversation:c1', 'conversation:c2', 'person:ana'])
    const left = await revalidateSockets([ana], rules)
    expect([...ana.rooms].sort()).toEqual(['conversation:c1', 'person:ana', 's1', 'task:t1'])
    expect(left.sort()).toEqual(['s1 conversation:c2', 's1 session:x', 's1 task:t2'])
  })

  it('keeps a room whose check could not answer, until one does', async () => {
    const ana = socket('s1', 'ana', ['board:b1'])
    await revalidateSockets([ana], rules)
    expect(ana.rooms.has('board:b1')).toBe(true)
  })

  it('takes a socket with no signed-in person out of every checked room', async () => {
    const anon = socket('s2', undefined, ['task:t1', 'board:b1'])
    await revalidateSockets([anon], rules)
    expect([...anon.rooms]).toEqual(['s2'])
  })

  it('with people named, checks only their sockets', async () => {
    const ana = socket('s1', 'ana', ['task:t2'])
    const ben = socket('s3', 'ben', ['task:t1'])
    await revalidateSockets([ana, ben], rules, ['ana'])
    expect(ana.rooms.has('task:t2')).toBe(false)
    expect(ben.rooms.has('task:t1')).toBe(true)
  })
})

describe('a person removed from the organisation', () => {
  afterEach(() => { delete (globalThis as { __wasp_io__?: unknown }).__wasp_io__ })

  it('has every socket of theirs ended, and nobody else\'s', async () => {
    const mine = [socket('s1', 'ana', []), socket('s2', 'ana', [])]
    const theirs = socket('s3', 'ben', [])
    ;(globalThis as { __wasp_io__?: unknown }).__wasp_io__ = { fetchSockets: async () => [...mine, theirs] }
    await disconnectPerson('ana')
    expect(mine.map((s) => s.disconnected)).toEqual([true, true])
    expect(theirs.disconnected).toBe(false)
  })
})

describe('a change that may end someone\'s access', () => {
  afterEach(() => { delete (globalThis as { __wasp_io__?: unknown }).__wasp_io__ })

  it('clears the voice recap of the conversations of the people it names, with no socket server too; none with nobody named', async () => {
    vi.mocked(forgetVoiceRecapsOf).mockClear()
    await leaveRoomsNoLongerAllowed(new Set(['ana']))
    expect(forgetVoiceRecapsOf).toHaveBeenLastCalledWith(['ana'])
    vi.mocked(forgetVoiceRecapsOf).mockClear()
    await leaveRoomsNoLongerAllowed()
    expect(forgetVoiceRecapsOf).not.toHaveBeenCalled()
  })

  it('ends voice held by the people it names who may no longer speak there, or checks everyone\'s with none named', async () => {
    ;(globalThis as { __wasp_io__?: unknown }).__wasp_io__ = { fetchSockets: async () => [] }
    await leaveRoomsNoLongerAllowed(new Set(['ana']))
    expect(endVoiceNoLongerAllowed).toHaveBeenLastCalledWith(['ana'])
    await leaveRoomsNoLongerAllowed()
    expect(endVoiceNoLongerAllowed).toHaveBeenLastCalledWith(undefined)
  })

  it("asks a running turn's stream and a person's conversation work again, with or without a socket server (rules 13, 20, 22)", async () => {
    delete (globalThis as { __wasp_io__?: unknown }).__wasp_io__
    await leaveRoomsNoLongerAllowed(['mia'])
    expect(recheckTurnAudiences).toHaveBeenLastCalledWith(['mia'])
    expect(stopWorkNoLongerEntitled).toHaveBeenLastCalledWith({ personIds: ['mia'] })
    await leaveRoomsNoLongerAllowed()
    expect(stopWorkNoLongerEntitled).toHaveBeenLastCalledWith({})
    vi.mocked(stopWorkNoLongerEntitled).mockClear()
    await leaveRoomsNoLongerAllowed(['mia'], { stopWork: false })
    expect(recheckTurnAudiences).toHaveBeenLastCalledWith(['mia'])
    expect(stopWorkNoLongerEntitled).not.toHaveBeenCalled()
  })
})
