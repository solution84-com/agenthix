/**
 * A conversations-list row's people (collaboration, *Screens*: the Conversations tab): who is in it as the header names
 * them, the first few and a count of the rest, and who said the last line, named as everywhere else.
 */
import { describe, expect, it, vi } from 'vitest'

const { members, users, agents } = vi.hoisted(() => ({
  members: [] as Array<{ conversationId: string; personId: string | null; agentId: string | null; joinedAt: Date }>,
  users: [] as unknown[],
  agents: [] as Array<{ id: string; name: string; avatarUrl: string | null }>,
}))

vi.mock('wasp/server', () => ({
  prisma: {
    conversationMember: { findMany: async () => members },
    user: { findMany: async () => users },
    agent: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => agents.filter(a => where.id.in.includes(a.id)) },
  },
  HttpError: Error,
}))

import { lastLineWho, rowMembersOf } from '../rowPeople'

const at = (m: number) => new Date(Date.UTC(2026, 10, 27, 9, m))
const user = (id: string, name: string, erased = false) => ({ id, displayName: name, avatarUrl: null, coverUrl: null, deactivatedAt: null, erasedAt: erased ? new Date() : null, auth: null })

describe("a row's members", () => {
  it('names everyone but the person, by when they joined, the lead among them, the first three and the rest counted', async () => {
    members.push(
      { conversationId: 'c1', personId: 'sam', agentId: null, joinedAt: at(0) },
      { conversationId: 'c1', personId: 'mia', agentId: null, joinedAt: at(1) },
      { conversationId: 'c1', agentId: 'scout', personId: null, joinedAt: at(2) },
      { conversationId: 'c1', personId: 'leo', agentId: null, joinedAt: at(3) },
      { conversationId: 'c1', personId: 'ada', agentId: null, joinedAt: at(4) },
    )
    users.push(user('mia', 'Mia'), user('sam', 'Sam'), user('leo', 'Leo'))
    agents.push({ id: 'kernel', name: 'Kernel', avatarUrl: null }, { id: 'scout', name: 'Scout', avatarUrl: null })
    const rows = await rowMembersOf([{ id: 'c1', leadId: 'kernel', createdAt: at(0) }, { id: 'task', leadId: 'kernel', createdAt: at(0) }], 'sam')
    expect(rows.get('c1')).toEqual({
      others: [
        { kind: 'agent', id: 'kernel', name: 'Kernel', avatarUrl: null },
        { kind: 'person', id: 'mia', name: 'Mia', avatarUrl: null },
        { kind: 'agent', id: 'scout', name: 'Scout', avatarUrl: null },
      ],
      more: 2,
    })
    expect(rows.has('task')).toBe(false)
  })
})

describe("who said a row's last line", () => {
  it('is the person, erased ones as Former member, or the agent that spoke, else the lead', async () => {
    users.length = 0
    users.push(user('leo', 'Leo'), user('gone', 'Gina', true))
    const who = await lastLineWho([
      { conversationId: 'a', role: 'PERSON', authorId: 'leo', agentId: null },
      { conversationId: 'b', role: 'PERSON', authorId: 'gone', agentId: null },
      { conversationId: 'c', role: 'AGENT', authorId: null, agentId: 'scout' },
      { conversationId: 'd', role: 'AGENT', authorId: null, agentId: null },
    ], new Map([['d', 'kernel']]))
    expect(Object.fromEntries(who)).toEqual({
      a: { kind: 'person', id: 'leo', name: 'Leo' },
      b: { kind: 'person', id: 'gone', name: 'Former member' },
      c: { kind: 'agent', id: 'scout', name: 'Scout' },
      d: { kind: 'agent', id: 'kernel', name: 'Kernel' },
    })
  })
})
