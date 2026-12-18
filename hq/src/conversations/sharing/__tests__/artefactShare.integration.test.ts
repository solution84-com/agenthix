/**
 * Sharing an artefact, against the real test database and hq's store (artefacts spec section 9; collaboration security
 * rules 2 and 6; artefacts security rule 11): Sam and Mia are in a Storefront conversation with Kernel; only Sam can
 * access Payments, where Kernel made a page in the Payments channel.
 *
 * - The preview names every file and Mia, who cannot access Payments; Mia cannot preview or share it.
 * - The share copies every file into a snapshot of the main conversation, with no source place, and posts Sam's own
 *   message carrying it: Mia then sees and opens the snapshot, and nothing of the artefact it came from.
 * - A share whose preview no longer holds (the artefact published again) writes nothing.
 */
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createAgent, createConversation, createProject, createUserWithRole } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { readConversationFile, writeConversationFile } from '../../../storage/conversationStore'
import { getArtefactSharePreview, shareArtefactWith, shareConversationArtefact } from '../artefactOperations'
import { conversationContentStore } from '../../../artefacts/content'
import { PREVIEW_CHANGED } from '../operations'
import { getArtefact, getConversationArtefacts } from '../../../artefacts/operations'
import { getConversationMessages } from '../../conversationQueries'
import { openJson } from '../../sealing'

const as = (user: { id: string }) => ({ user }) as never
const ID = '20261127T102700000Z-0a0b0c0d'
const CONTENT = `${ID}_00000001`
const FILES: Record<string, string> = {
  'index.html': '<link href="style.css"><h1>Refunds by device</h1>',
  'style.css': 'h1{}',
  'old-draft.png': 'not really a png',
}
const sha = (t: string) => createHash('sha256').update(Buffer.from(t)).digest('hex')

async function world() {
  const [sam, mia] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const [storefront, payments] = await Promise.all([createProject({ name: 'Storefront' }), createProject({ name: 'Payments' })])
  await prisma.projectMember.createMany({ data: [
    { projectId: storefront.id, userId: sam.id, role: 'MEMBER' },
    { projectId: storefront.id, userId: mia.id, role: 'MEMBER' },
    { projectId: payments.id, userId: sam.id, role: 'MEMBER' },
  ] })
  const kernel = await createAgent({ name: 'Kernel' })
  const conversation = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id, agentId: kernel.id })
  await prisma.conversationMember.create({ data: { conversationId: conversation.id, personId: mia.id, role: 'MEMBER', addedById: sam.id } })
  const place = `project:${payments.id}`
  const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place } })
  for (const [path, text] of Object.entries(FILES)) {
    await writeConversationFile({ conversationId: conversation.id, kind: 'artefact', itemId: CONTENT }, path, Buffer.from(text))
  }
  await prisma.conversationArtefact.create({
    data: {
      id: ID, conversationId: conversation.id, channelId: channel.id, sourcePlaces: [place], title: 'Refunds by device', kind: 'page',
      entry: 'index.html', madeByAgentId: kernel.id, madeInPlace: place, madeForUserId: sam.id, contentId: CONTENT,
      publishedAt: new Date(), firstShownAt: new Date(), shownAfterSeq: 0,
      files: Object.entries(FILES).map(([path, text]) => ({ path, size: Buffer.byteLength(text), sha256: sha(text) })),
    },
  })
  return { sam, mia, conversation, payments }
}

describe('sharing an artefact @SC-2283', () => {
  it('previews every file, then copies them into a snapshot of the main conversation that Mia sees, under Sam\'s name', async () => {
    const w = await world()
    const preview = await getArtefactSharePreview({ conversationId: w.conversation.id, artefactId: ID }, as(w.sam))
    expect(preview).toMatchObject({ title: 'Refunds by device', from: { kind: 'project', name: 'Payments' }, notShown: ['old-draft.png'] })
    expect(preview.files.map(f => f.path)).toEqual(['index.html', 'style.css', 'old-draft.png'])
    expect(preview.cannotAccess.map(p => p.personId)).toEqual([w.mia.id])

    const shared = await shareConversationArtefact({
      conversationId: w.conversation.id, artefactId: ID, previewKey: preview.previewKey, clientMessageId: 'share-1',
    }, as(w.sam))
    const snap = await prisma.conversationArtefact.findUniqueOrThrow({ where: { id: shared.artefactId } })
    expect(snap).toMatchObject({ channelId: null, sourcePlaces: [], madeByAgentId: null, madeForUserId: w.sam.id, shownAfterSeq: null })
    expect(snap.contentId).not.toBe(CONTENT)
    for (const [path, text] of Object.entries(FILES)) {
      const bytes = await readConversationFile({ conversationId: w.conversation.id, kind: 'artefact', itemId: snap.contentId! }, path)
      expect(Buffer.from(bytes!).toString()).toBe(text)
    }
    const message = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: shared.messageId } })
    expect(message).toMatchObject({ role: 'PERSON', authorId: w.sam.id, channelId: null, sourcePlaces: [], queueState: 'TAKEN', turnId: null })
    expect(openJson(message.body)).toEqual({ text: 'Refunds by device', sharedFrom: { kind: 'project', name: 'Payments' }, sharedArtefact: snap.id })

    // Mia sees the snapshot, and nothing of the artefact it came from.
    const miasList = await getConversationArtefacts({ conversationId: w.conversation.id }, as(w.mia))
    expect(miasList.artefacts.map(a => a.id)).toEqual([snap.id])
    expect(await getArtefact({ artefactId: snap.id }, as(w.mia))).toMatchObject({ state: 'shown', copyTo: { any: true } })
    await expect(getArtefact({ artefactId: ID }, as(w.mia))).rejects.toMatchObject({ statusCode: 404 })
    const miasPage = JSON.stringify(await getConversationMessages({ conversationId: w.conversation.id, limit: 50 } as never, as(w.mia)))
    expect(miasPage).toContain(snap.id)
    expect(miasPage).not.toContain(ID)
    expect(miasPage).not.toContain(w.payments.id)

    // The same client id again: the same share, nothing more.
    const again = await shareConversationArtefact({
      conversationId: w.conversation.id, artefactId: ID, previewKey: preview.previewKey, clientMessageId: 'share-1',
    }, as(w.sam))
    expect(again).toMatchObject({ messageId: shared.messageId, artefactId: snap.id, duplicate: true })
    expect(await prisma.conversationArtefact.count({ where: { conversationId: w.conversation.id } })).toBe(2)
  })

  it('is refused, as not found, to Mia, who cannot see the artefact', async () => {
    const w = await world()
    await expect(getArtefactSharePreview({ conversationId: w.conversation.id, artefactId: ID }, as(w.mia))).rejects.toMatchObject({ statusCode: 404 })
    await expect(shareConversationArtefact({ conversationId: w.conversation.id, artefactId: ID, previewKey: 'x', clientMessageId: 'm1' }, as(w.mia)))
      .rejects.toMatchObject({ statusCode: 404 })
  })

  it('writes nothing once the artefact was published again after the preview', async () => {
    const w = await world()
    const preview = await getArtefactSharePreview({ conversationId: w.conversation.id, artefactId: ID }, as(w.sam))
    const NEXT = `${ID}_00000002`
    for (const [path, text] of Object.entries(FILES)) {
      await writeConversationFile({ conversationId: w.conversation.id, kind: 'artefact', itemId: NEXT }, path, Buffer.from(text))
    }
    await prisma.conversationArtefact.update({ where: { id: ID }, data: { contentId: NEXT } })
    await expect(shareConversationArtefact({
      conversationId: w.conversation.id, artefactId: ID, previewKey: preview.previewKey, clientMessageId: 'share-2',
    }, as(w.sam))).rejects.toMatchObject({ statusCode: 409, message: PREVIEW_CHANGED })
    expect(await prisma.conversationArtefact.count({ where: { conversationId: w.conversation.id } })).toBe(1)
    expect(await prisma.conversationMessage.count({ where: { conversationId: w.conversation.id, clientMessageId: 'share-2' } })).toBe(0)
  })

  it('writes nothing when someone who cannot access Payments joins while its files are copied', async () => {
    const w = await world()
    const leo = await createUserWithRole('MEMBER')
    const preview = await getArtefactSharePreview({ conversationId: w.conversation.id, artefactId: ID }, as(w.sam))
    let joined = false
    const joinsWhileCopying = {
      ...conversationContentStore,
      async write(item: Parameters<typeof conversationContentStore.write>[0], path: string, bytes: Uint8Array) {
        if (!joined) {
          joined = true
          await prisma.conversationMember.create({ data: { conversationId: w.conversation.id, personId: leo.id, role: 'MEMBER', addedById: w.sam.id } })
        }
        await conversationContentStore.write(item, path, bytes)
      },
    }
    await expect(shareArtefactWith({
      conversationId: w.conversation.id, artefactId: ID, previewKey: preview.previewKey, clientMessageId: 'share-3',
    }, as(w.sam), joinsWhileCopying)).rejects.toMatchObject({ statusCode: 409, message: PREVIEW_CHANGED })
    expect(joined).toBe(true)
    expect(await prisma.conversationArtefact.count({ where: { conversationId: w.conversation.id } })).toBe(1)
    expect(await prisma.conversationMessage.count({ where: { conversationId: w.conversation.id, clientMessageId: 'share-3' } })).toBe(0)
  })

  it('again replaces the snapshot with what the artefact shows now, posting a new message, and removes the set it replaced', async () => {
    const w = await world()
    const first = await getArtefactSharePreview({ conversationId: w.conversation.id, artefactId: ID }, as(w.sam))
    const one = await shareConversationArtefact({ conversationId: w.conversation.id, artefactId: ID, previewKey: first.previewKey, clientMessageId: 'share-a' }, as(w.sam))
    const before = await prisma.conversationArtefact.findUniqueOrThrow({ where: { id: one.artefactId } })

    // Kernel publishes again: one file changed.
    const NEXT = `${ID}_00000002`
    const next = { ...FILES, 'index.html': '<link href="style.css"><h1>Refunds by device, with Android</h1>' }
    for (const [path, text] of Object.entries(next)) {
      await writeConversationFile({ conversationId: w.conversation.id, kind: 'artefact', itemId: NEXT }, path, Buffer.from(text))
    }
    await prisma.conversationArtefact.update({ where: { id: ID }, data: {
      contentId: NEXT, files: Object.entries(next).map(([path, text]) => ({ path, size: Buffer.byteLength(text), sha256: sha(text) })),
    } })

    const second = await getArtefactSharePreview({ conversationId: w.conversation.id, artefactId: ID }, as(w.sam))
    const two = await shareConversationArtefact({ conversationId: w.conversation.id, artefactId: ID, previewKey: second.previewKey, clientMessageId: 'share-b' }, as(w.sam))
    expect(two.artefactId).toBe(one.artefactId)
    expect(two.messageId).not.toBe(one.messageId)
    const after = await prisma.conversationArtefact.findUniqueOrThrow({ where: { id: one.artefactId } })
    expect(after.contentId).not.toBe(before.contentId)
    const page = await readConversationFile({ conversationId: w.conversation.id, kind: 'artefact', itemId: after.contentId! }, 'index.html')
    expect(Buffer.from(page!).toString()).toBe(next['index.html'])
    expect(await readConversationFile({ conversationId: w.conversation.id, kind: 'artefact', itemId: before.contentId! }, 'index.html')).toBeNull()
    expect(await prisma.conversationArtefact.count({ where: { conversationId: w.conversation.id } })).toBe(2)

    // The column that links them is hq's alone: no read gives it to a screen.
    const miasList = JSON.stringify(await getConversationArtefacts({ conversationId: w.conversation.id }, as(w.mia)))
    expect(miasList).not.toContain(ID)
    expect(miasList).not.toContain('sharedFromArtefactId')
  })
})
