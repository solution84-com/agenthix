/**
 * hq's conversation store against the real test database (storage spec section 6, security rules 7 and 9): deleting a
 * conversation removes its rows, then its folder; the daily sweep removes a folder whose conversation has no row; no
 * ticket is signed once the conversation is gone.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createAgent, createUserWithRole, withOpener } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../conversations/coordinator/scheduler', () => ({ scheduleConversation: vi.fn(), stopRunningTurn: vi.fn() }))
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { deleteConversation } from '../../../conversations/work/deleting'
import { conversationTicketDeps, issueConversationFileTicket } from '../../../relays/conversationTickets'
import { readConversationFile, writeConversationFile } from '../files'
import { sweepConversationStore } from '../sweep'

const folderOf = (id: string) => path.join(fs.realpathSync(process.env.HQ_STORAGE_ROOT as string), 'conversations', id)

async function conversation() {
  const person = await createUserWithRole('MEMBER')
  const agent = await createAgent({ name: 'Developer' })
  const row = await prisma.conversation.create({ data: withOpener({ home: 'PERSON', openedById: person.id, agentId: agent.id }) })
  return { person, id: row.id }
}

describe('a conversation\'s files in hq\'s store @SC-2270', () => {
  it('are gone with the conversation, and no ticket is signed for them after', async () => {
    const { person, id } = await conversation()
    const item = { conversationId: id, kind: 'attachment' as const, itemId: 'att1' }
    await writeConversationFile(item, 'photo.png', new Uint8Array([1, 2, 3]))
    expect(fs.existsSync(folderOf(id))).toBe(true)

    await deleteConversation({ conversationId: id }, { user: { id: person.id } })
    expect(await prisma.conversation.count({ where: { id } })).toBe(0)
    expect(fs.existsSync(folderOf(id))).toBe(false)
    expect(await readConversationFile(item, 'photo.png')).toBeNull()
    await expect(issueConversationFileTicket(
      { ref: { space: 'conversation', conversation: id, kind: 'attachment', item: 'att1', path: 'photo.png' }, person: person.id, purpose: 'preview' },
      conversationTicketDeps(async () => true),
    )).rejects.toMatchObject({ reason: 'no-record' })
  })

  it('are swept once a day old when their conversation has no row, and kept while it has one', async () => {
    const { id: kept } = await conversation()
    const orphan = 'c0ffee00-0000-4000-8000-000000000001'
    for (const conversationId of [kept, orphan]) {
      await writeConversationFile({ conversationId, kind: 'artefact', itemId: 'a1' }, 'index.html', new Uint8Array([60]))
      const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
      fs.utimesSync(folderOf(conversationId), old, old)
    }
    await sweepConversationStore()
    expect(fs.existsSync(folderOf(orphan))).toBe(false)
    expect(fs.existsSync(folderOf(kept))).toBe(true)
  })
})
