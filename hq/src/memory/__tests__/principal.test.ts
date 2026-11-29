/**
 * Who a memory tool call is for (memory and knowledge spec, The agent's tools): a person's own scopes are reached
 * only where nobody else reads the work — never from a task's thread, which its project's members all read, unless
 * the task is in that person's own space.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { TurnCapability } from '../../conversations/contract'

const db = vi.hoisted(() => ({ personalOwner: null as string | null, shared: new Set<string>(), runPerson: null as string | null }))

vi.mock('wasp/server', () => ({
  prisma: {
    user: { findUnique: async () => ({ deactivatedAt: null }) },
    agentSession: { findUnique: async ({ where }: { where: { id: string } }) => (where.id === 'worker-session' ? { conversationId: 'c-shared' } : { conversationId: null }) },
  },
}))
// The one memory rule is its own file's to test (conversations/memory/__tests__): here, a conversation either shares or not.
vi.mock('../../conversations/memory/memoryRule', () => ({
  mayUseMemory: async (personId: string | null, where: { conversationId: string }) => !!personId && !db.shared.has(where.conversationId),
  sessionMayUseMemory: async (session: { conversationId: string | null }, personId: string | null) => !!personId && !(session.conversationId && db.shared.has(session.conversationId)),
}))
vi.mock('../../projects/personalProject', () => ({ personalOwnerOf: async () => db.personalOwner }))
vi.mock('../../server/controlplane/runOnBehalfOf', () => ({ personOfRun: async () => db.runPerson }))

import { memoryPrincipalOf } from '../principal'

const turn = (over: Partial<TurnCapability>) =>
  ({ kind: 'turn', turn: { conversationId: 'c1', agentId: 'a1', actingUserId: 'carol', readerUserId: 'carol', home: 'PROJECT', projectId: 'p1', taskId: null, ...over } as TurnCapability }) as const

beforeEach(() => { db.personalOwner = null; db.shared = new Set(); db.runPerson = null })

describe('memoryPrincipalOf for a turn @SC-2102', () => {
  it('is for the person in their own conversation', async () => {
    expect(await memoryPrincipalOf(turn({ home: 'PROJECT' }), 'recall')).toEqual({ personId: 'carol', agentId: 'a1', place: { type: 'project', id: 'p1' } })
    expect((await memoryPrincipalOf(turn({ home: 'PERSON', projectId: null }), 'recall')).personId).toBe('carol')
  })

  it('is for no person in a task\'s thread, so it reaches no memory', async () => {
    expect(await memoryPrincipalOf(turn({ home: 'TASK', taskId: 't1' }), 'recall')).toEqual({ personId: null, agentId: 'a1', place: { type: 'project', id: 'p1' } })
  })

  it('is for the person in a task\'s thread in their own space', async () => {
    db.personalOwner = 'carol'
    expect((await memoryPrincipalOf(turn({ home: 'TASK', taskId: 't1' }), 'recall')).personId).toBe('carol')
  })
})

describe('no personal memory where others read', () => {
  it('is for no person in a turn of a conversation more than one person is in', async () => {
    db.shared.add('c1')
    expect(await memoryPrincipalOf(turn({ home: 'PROJECT' }), 'recall')).toEqual({ personId: null, agentId: 'a1', place: { type: 'project', id: 'p1' } })
    expect((await memoryPrincipalOf(turn({ home: 'PERSON', projectId: null }), 'remember')).personId).toBeNull()
  })

  const run = (sessionId: string) => ({
    kind: 'run', claims: { agentId: 'a1', sessionId, startedBy: 'person', runner: { kind: 'person', userId: 'carol' }, projectId: 'p1' },
  }) as never

  it("is for no person in a worker's run for such a conversation, and for its person in any other run of theirs", async () => {
    db.runPerson = 'carol'
    expect((await memoryPrincipalOf(run('worker-session'), 'recall')).personId).toBe('carol')
    db.shared.add('c-shared')
    expect((await memoryPrincipalOf(run('worker-session'), 'recall')).personId).toBeNull()
    expect((await memoryPrincipalOf(run('own-chat'), 'recall')).personId).toBe('carol')
  })
})
