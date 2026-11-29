/**
 * Leaving the organisation from many conversations at once (adr-0100, adr-0209): the person's going writes each
 * conversation's membership lines in the same transaction as the rest, and stays well inside its time bound. The
 * worst case for each conversation: they opened it in their own space and are its only admin, so it writes three
 * lines (they left, the next person made admin, the home passed).
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createUserWithRole, createAgent, addMember } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { removePerson } from '../leaving'
import { openJson } from '../../conversations/sealing'

const CONVERSATIONS = 50

describe('removePerson from fifty conversations @SC-2277', () => {
  it('writes every line in its one transaction, well inside the time bound', async () => {
    const admin = await createUserWithRole('ADMIN')
    const target = await createUserWithRole('MEMBER')
    const stays = await createUserWithRole('MEMBER')
    const agent = await createAgent()
    const ids: string[] = []
    for (let i = 0; i < CONVERSATIONS; i++) {
      const c = await prisma.conversation.create({
        data: { home: 'PERSON', openedById: target.id, agentId: agent.id, members: { create: { personId: target.id, role: 'ADMIN', addedById: target.id } } },
      })
      await addMember(c.id, stays.id)
      ids.push(c.id)
    }

    const started = performance.now()
    await removePerson({ userId: target.id }, { user: { id: admin.id } } as any)
    const took = performance.now() - started
    console.info(`removePerson from ${CONVERSATIONS} conversations took ${Math.round(took)} ms`)

    const lines = await prisma.conversationMessage.findMany({ where: { conversationId: { in: ids }, kind: 'NOTICE' }, select: { body: true } })
    const changes = lines.map(l => (openJson(l.body) as { membership?: { change: string } }).membership?.change)
    expect(changes.filter(c => c === 'left_organisation')).toHaveLength(CONVERSATIONS)
    expect(changes.filter(c => c === 'made_admin')).toHaveLength(CONVERSATIONS)
    expect(changes.filter(c => c === 'home_passed')).toHaveLength(CONVERSATIONS)
    // The transaction's bound is 60 s; a quarter of it is the margin this keeps.
    expect(took).toBeLessThan(15_000)
  }, 120_000)
})
