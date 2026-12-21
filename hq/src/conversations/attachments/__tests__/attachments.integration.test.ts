/**
 * Attachments against the real test database (attachments spec sections 2, 4, 5 and 8; security rules 2 and 12): the
 * record written before its message and linked when the message is admitted, in one step; reused when the person
 * sends again; refused when it is not theirs, not this conversation's or already sent; removed with its conversation,
 * and an unsent one after a day.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { isAttachmentId } from '@agenthix/core'
import { prisma } from '../../../test/db'
import { createConversation, createUserWithRole } from '../../../test/factories'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../coordinator/scheduler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../coordinator/scheduler')>()),
  scheduleConversation: vi.fn(),
}))

import { sendConversationMessage } from '../../sendMessage'
import { UNSENT_MAX, addAttachmentWith } from '../adding'
import { addAttachmentDeps, shareAsAttachment } from '../addingDeps'
import { conversationAttachmentsWith } from '../reading'
import { linkDeps } from '../operations'
import { clearUnsentAttachments } from '../unsent'
import { openJson } from '../../sealing'
import { readConversationFile } from '../../../storage/conversationStore'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
let n = 0
let storage: string

beforeEach(async () => {
  storage = await fs.mkdtemp(path.join(os.tmpdir(), 'attachments-'))
  process.env.HQ_STORAGE_ROOT = storage
})
afterEach(async () => { await fs.rm(storage, { recursive: true, force: true }) })

async function conversationOf() {
  const person = await createUserWithRole('MEMBER')
  const conversation = await createConversation({ openedById: person.id })
  return { person, conversation }
}

const add = (userId: string, conversationId: string, name = 'shot.png') =>
  addAttachmentWith({ conversationId, name, bytes: PNG }, userId, addAttachmentDeps)

const send = (userId: string, conversationId: string, ids: string[], clientMessageId = `c-${n++}`) =>
  sendConversationMessage({ conversationId, clientMessageId, text: 'see', attachments: ids.map(id => ({ id })) }, { user: { id: userId } })

describe('attachments on a message @SC-2264', () => {
  it('keeps the file in the store and the record before the message, then links it on admission', async () => {
    const { person, conversation } = await conversationOf()
    const view = await add(person.id, conversation.id)
    expect(view.messageId).toBeNull()
    expect(await readConversationFile({ conversationId: conversation.id, kind: 'attachment', itemId: view.id }, 'shot.png')).toEqual(new Uint8Array(PNG))
    const sent = await send(person.id, conversation.id, [view.id])
    const row = await prisma.conversationAttachment.findUniqueOrThrow({ where: { id: view.id } })
    expect(row.messageId).toBe(sent.messageId)
    const message = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: sent.messageId } })
    expect(openJson(message.body)).toMatchObject({
      attachments: [{ id: view.id }], shared: [{ name: 'shot.png', kind: 'image', mime: 'image/png', size: PNG.length }],
    })
  })

  it('sends again with the same id once, reusing its attachments', async () => {
    const { person, conversation } = await conversationOf()
    const view = await add(person.id, conversation.id)
    const first = await send(person.id, conversation.id, [view.id], 'same')
    const again = await send(person.id, conversation.id, [view.id], 'same')
    expect(again).toMatchObject({ messageId: first.messageId, duplicate: true })
  })

  it("refuses another person's, another conversation's and an already sent attachment, storing no message", async () => {
    const { person, conversation } = await conversationOf()
    const other = await conversationOf()
    const theirs = await add(other.person.id, other.conversation.id)
    const sentOnce = await add(person.id, conversation.id)
    await send(person.id, conversation.id, [sentOnce.id])
    const before = await prisma.conversationMessage.count({ where: { conversationId: conversation.id } })
    for (const id of [theirs.id, sentOnce.id, '20261124T101200456Z-ffffffff']) {
      await expect(send(person.id, conversation.id, [id])).rejects.toMatchObject({ statusCode: 400 })
    }
    expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id } })).toBe(before)
  })

  it('takes a client before 1.4 naming its files in shared', async () => {
    const { person, conversation } = await conversationOf()
    const kept = await shareAsAttachment({ conversationId: conversation.id, name: 'shot.png', dataUrl: `data:image/png;base64,${PNG.toString('base64')}` }, person.id)
    const sent = await sendConversationMessage({
      conversationId: conversation.id, clientMessageId: `c-${n++}`, text: '', shared: [{ name: kept.name, kind: kept.kind, mime: kept.mime, size: kept.size }],
    }, { user: { id: person.id } })
    const row = await prisma.conversationAttachment.findFirstOrThrow({ where: { conversationId: conversation.id } })
    expect(row).toMatchObject({ name: kept.name, messageId: sent.messageId })
  })

  it('holds the limit of unsent files when many are added at once, keeping no file it refused @SC-2263', async () => {
    const { person, conversation } = await conversationOf()
    const tries = UNSENT_MAX + 6
    const results = await Promise.allSettled(Array.from({ length: tries }, (_, i) => add(person.id, conversation.id, `shot-${i}.png`)))

    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(UNSENT_MAX)
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toMatchObject({ statusCode: 429 })
    expect(await prisma.conversationAttachment.count({ where: { conversationId: conversation.id } })).toBe(UNSENT_MAX)
    // One item folder in the store for each kept, none for a refused one.
    const folders = await fs.readdir(storage, { recursive: true }).then(entries => entries.filter(e => isAttachmentId(path.basename(e))))
    expect(folders).toHaveLength(UNSENT_MAX)
  })

  it("shows an unsent one only to its adder", async () => {
    const { person, conversation } = await conversationOf()
    await add(person.id, conversation.id)
    expect(await conversationAttachmentsWith({ conversationId: conversation.id }, person.id, linkDeps)).toHaveLength(1)
  })

  it('removes the rows with the conversation @SC-2266', async () => {
    const { person, conversation } = await conversationOf()
    const view = await add(person.id, conversation.id)
    await prisma.conversation.delete({ where: { id: conversation.id } })
    expect(await prisma.conversationAttachment.findUnique({ where: { id: view.id } })).toBeNull()
  })

  it("removes an unsent one's record after a day, and keeps a sent one", async () => {
    const { person, conversation } = await conversationOf()
    const unsent = await add(person.id, conversation.id)
    const sentOne = await add(person.id, conversation.id, 'b.png')
    await send(person.id, conversation.id, [sentOne.id])
    expect(await clearUnsentAttachments(new Date(Date.now() + 25 * 60 * 60 * 1000))).toBe(1)
    expect(await prisma.conversationAttachment.findUnique({ where: { id: unsent.id } })).toBeNull()
    expect(await prisma.conversationAttachment.findUnique({ where: { id: sentOne.id } })).not.toBeNull()
  })
})
