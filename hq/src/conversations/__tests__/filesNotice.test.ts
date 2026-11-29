/**
 * The one-time notice in a project conversation's tray (collaboration, section 2): said once per person per project,
 * only in a shared project's conversation with an agent, to a member who can access the project.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const s = vi.hoisted(() => ({
  ref: { id: 'conv', home: 'PROJECT', projectId: 'storefront', agentId: 'kernel' } as Record<string, unknown>,
  seen: new Set<string>(), member: true, access: true, personal: false,
}))
vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {
    project: { findUnique: async () => ({ name: 'Storefront', personalOwnerId: s.personal ? 'sam' : null }) },
    agent: { findUnique: async () => ({ name: 'Kernel' }) },
    conversationFilesNoticeSeen: {
      findUnique: async ({ where }: { where: { userId_projectId: { userId: string; projectId: string } } }) =>
        s.seen.has(`${where.userId_projectId.userId}:${where.userId_projectId.projectId}`) ? { userId: 'x' } : null,
      upsert: async ({ create }: { create: { userId: string; projectId: string } }) => { s.seen.add(`${create.userId}:${create.projectId}`) },
    },
  },
}))
vi.mock('../readingRule', () => ({ requireConversationReader: async () => s.ref }))
vi.mock('../members/reading', () => ({ isPersonIn: async () => s.member, canAccessPlace: async () => s.access }))

import { dismissFilesNotice, getFilesNotice } from '../filesNotice'

const sam = { user: { id: 'sam' } }
beforeEach(() => { s.seen.clear(); s.member = true; s.access = true; s.personal = false; s.ref = { id: 'conv', home: 'PROJECT', projectId: 'storefront', agentId: 'kernel' } })

describe('the files notice', () => {
  it('is said once per person and project, naming the agent and the project, until Got it', async () => {
    const first = await getFilesNotice({ conversationId: 'conv' }, sam)
    expect(first.show).toBe(true)
    expect(first.text).toContain("If Kernel copies a file into Storefront to work on it, Storefront's agents can read that copy.")
    await dismissFilesNotice({ conversationId: 'conv' }, sam)
    expect(await getFilesNotice({ conversationId: 'conv' }, sam)).toEqual({ show: false, text: null })
    expect((await getFilesNotice({ conversationId: 'conv' }, { user: { id: 'mia' } })).show).toBe(true)
  })

  it('is not said in someone\'s space, a personal project, without an agent, or to someone who cannot access the project', async () => {
    const cases = [
      () => { s.ref = { ...s.ref, home: 'PERSON', projectId: null } }, () => { s.personal = true }, () => { s.ref = { ...s.ref, agentId: null } },
      () => { s.access = false }, () => { s.member = false },
    ]
    for (const set of cases) {
      s.member = true; s.access = true; s.personal = false; s.ref = { id: 'conv', home: 'PROJECT', projectId: 'storefront', agentId: 'kernel' }
      set()
      expect(await getFilesNotice({ conversationId: 'conv' }, sam)).toEqual({ show: false, text: null })
      await dismissFilesNotice({ conversationId: 'conv' }, sam)
    }
    expect(s.seen.size).toBe(0)
  })
})
