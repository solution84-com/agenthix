/**
 * Who reads a conversation (adr-0209; collaboration security rule 12): its members and nobody else; a task's thread,
 * its project's members, without looking at member rows.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { state, prisma, HttpError } = vi.hoisted(() => {
  class HttpError extends Error {
    constructor(readonly statusCode: number, message?: string) { super(message) }
  }
  const state = {
    memberReads: 0,
    conversation: null as null | Record<string, unknown>,
    members: [] as string[],
    standing: {} as Record<string, 'works' | 'reads' | 'none'>,
  }
  const prisma = {
    conversation: { findUnique: async () => state.conversation },
    conversationMember: {
      findFirst: async ({ where }: { where: { personId: string } }) => { state.memberReads++; return state.members.includes(where.personId) ? { id: 'm' } : null },
    },
    task: { findUnique: async () => null },
  }
  return { state, prisma, HttpError }
})
vi.mock('wasp/server', () => ({ prisma, HttpError }))
vi.mock('../../projects/membership', () => ({
  projectStanding: async (_projectId: string, userId: string) => state.standing[userId] ?? 'none',
  entitledProjectsFilter: () => ({}),
  VIEWER_REFUSAL: 'A Viewer reads this project and changes nothing; ask one of its admins.',
}))
vi.mock('../taskThread/lead', () => ({ noLeadWords: async () => 'Assign an agent' }))

import { readConversationAs, requireConversationReader, requireConversationSpeaker } from '../readingRule'

const base = { id: 'c1', taskId: null, agentId: 'kernel', status: 'ACTIVE', closedReason: null }
const inProject = { ...base, home: 'PROJECT', projectId: 'storefront', openedById: 'sam' }
const inSamsSpace = { ...base, home: 'PERSON', projectId: null, openedById: 'sam' }

beforeEach(() => {
  state.memberReads = 0
  state.conversation = inProject
  state.members = []
  state.standing = { sam: 'works' }
})

describe('a conversation with members of its own @SC-2281', () => {
  it('is read by a member who did not open it', async () => {
    state.members = ['sam', 'mia']
    state.standing.mia = 'works'
    await expect(requireConversationReader('c1', 'mia')).resolves.toMatchObject({ id: 'c1' })
    await expect(requireConversationSpeaker('c1', 'mia')).resolves.toMatchObject({ id: 'c1' })
  })

  it('does not exist for someone who is not a member, a project admin and its own opener included', async () => {
    state.members = ['mia']
    state.standing = { sam: 'works', mia: 'works', admin: 'works' }
    await expect(requireConversationReader('c1', 'admin')).rejects.toMatchObject({ statusCode: 404, message: 'Conversation not found' })
    await expect(requireConversationReader('c1', 'sam')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('has no opener fallback: a conversation with no member rows is nobody\'s', async () => {
    await expect(requireConversationReader('c1', 'sam')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('is read and spoken in by a member who cannot work in its project: their turn acts in their own space', async () => {
    state.members = ['sam', 'leo']
    await expect(requireConversationReader('c1', 'leo')).resolves.toMatchObject({ id: 'c1' })
    await expect(readConversationAs('c1', 'leo')).resolves.toMatchObject({ speakingRefusal: null })
    await expect(requireConversationSpeaker('c1', 'leo')).resolves.toMatchObject({ id: 'c1' })
  })

  it("is read and spoken in by a member of a conversation in someone else's own space", async () => {
    state.conversation = inSamsSpace
    state.members = ['sam', 'mia']
    await expect(readConversationAs('c1', 'mia')).resolves.toMatchObject({ speakingRefusal: null })
    await expect(readConversationAs('c1', 'sam')).resolves.toMatchObject({ speakingRefusal: null })
  })

  it("is read and not spoken in by a Viewer of its project, as everywhere (adr-0102)", async () => {
    state.members = ['sam', 'vic']
    state.standing.vic = 'reads'
    await expect(requireConversationReader('c1', 'vic')).resolves.toMatchObject({ id: 'c1' })
    await expect(requireConversationSpeaker('c1', 'vic')).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('Viewer') })
  })

  it('is still not spoken in once closed', async () => {
    state.conversation = { ...inProject, status: 'CLOSED' }
    state.members = ['sam']
    await expect(requireConversationSpeaker('c1', 'sam')).rejects.toMatchObject({ statusCode: 409 })
  })

  it("is read by its project's members when it is a task's, and member rows are never read", async () => {
    state.conversation = { ...base, home: 'TASK', projectId: 'storefront', openedById: 'sam' }
    state.standing = { sam: 'works', mia: 'works' }
    await expect(requireConversationReader('c1', 'mia')).resolves.toMatchObject({ id: 'c1' })
    await expect(requireConversationReader('c1', 'leo')).rejects.toMatchObject({ statusCode: 404 })
    expect(state.memberReads).toBe(0)
  })
})
