/**
 * Which of a person's conversations leaving a project closes (adr-0209; collaboration security rule 12): only those no
 * one else is in. Deleting a project closes all of them. Against the real database: `leavingAndAccess.integration.test.ts`.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../../work/registry', () => ({ operationOwner: () => ({}) }))
vi.mock('../../work/toolCalls/requests', () => ({ requestDone: async () => {} }))

import { closeProjectConversations } from '../../closing'
import { onlyTheirs } from '../ownConversations'

function fakeTx() {
  const calls: unknown[] = []
  const tx = { conversation: { updateMany: async (args: unknown) => { calls.push(args); return { count: 0 } } } }
  return { calls, tx: tx as never }
}

describe('the conversations a person going takes with them @SC-2277', () => {
  it("a person's own conversations are those no other person has a row in, whoever opened them", () => {
    expect(onlyTheirs(['sam'])).toEqual({
      OR: [{ openedById: { in: ['sam'] } }, { members: { some: { personId: { in: ['sam'] } } } }],
      members: { none: { personId: { notIn: ['sam'] } } },
    })
  })

  it('leaving a project closes only the conversations no other person is in, whoever opened them', async () => {
    const { calls, tx } = fakeTx()
    await closeProjectConversations(tx, 'p1', 'LEFT_PROJECT', ['sam', 'mia'])
    expect(calls).toEqual([{
      where: {
        home: 'PROJECT', projectId: 'p1', status: { not: 'CLOSED' },
        OR: [{ openedById: { in: ['sam', 'mia'] } }, { members: { some: { personId: { in: ['sam', 'mia'] } } } }],
        members: { none: { personId: { notIn: ['sam', 'mia'] } } },
      },
      data: { status: 'CLOSED', closedReason: 'LEFT_PROJECT' },
    }])
  })

  it('deleting a project closes every conversation homed there', async () => {
    const { calls, tx } = fakeTx()
    await closeProjectConversations(tx, 'p1', 'PROJECT_DELETED')
    expect(calls).toEqual([{ where: { home: 'PROJECT', projectId: 'p1', status: { not: 'CLOSED' } }, data: { status: 'CLOSED', closedReason: 'PROJECT_DELETED' } }])
  })
})
