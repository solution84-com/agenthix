/**
 * A person's artefact operations against the real test database (artefacts spec security rules 1, 6, 9 and 10;
 * sections 7 and 8): access follows the conversation and its part, never where files are kept; a ticket needs a live
 * record naming exactly the published set; Recently deleted and Restore. The artefact's files are written into hq's store as a publish would.
 */
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createProject, createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
const site = vi.hoisted(() => ({ place: vi.fn() }))
vi.mock('../siteArtefacts', async importOriginal => ({ ...(await importOriginal<object>()), placeOnSite: site.place }))
vi.mock('../../storage/storageSite', () => ({ resolveStorageSite: async () => 'site-1' }))
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { writeConversationFile } from '../../storage/conversationStore'
import {
  copyArtefactTo, deleteArtefact, getArtefact, getConversationArtefacts, getProjectArtefacts, openArtefact, restoreArtefact,
} from '../operations'
import { isLiveArtefactRef } from '../tickets'
import { artefactItemsRecorded, clearRecentlyDeleted } from '../clearing'

const as = (user: { id: string } | null) => ({ user }) as never
const ID = '20261123T101500123Z-9c8d7e6f'
const CONTENT = `${ID}_00000001`
const html = Buffer.from('<h1>Plan</h1>')

async function published(over: Record<string, unknown> = {}) {
  const person = await createUserWithRole('MEMBER')
  const conversation = await createConversation({ openedById: person.id })
  await writeConversationFile({ conversationId: conversation.id, kind: 'artefact', itemId: CONTENT }, 'index.html', html)
  const row = await prisma.conversationArtefact.create({
    data: {
      id: ID, conversationId: conversation.id, sourcePlaces: [`person:${person.id}`], title: 'Plan', kind: 'page', entry: 'index.html',
      madeInPlace: `person:${person.id}`, contentId: CONTENT, publishedAt: new Date(), firstShownAt: new Date(), shownAfterSeq: 0,
      files: [{ path: 'index.html', size: html.length, sha256: createHash('sha256').update(html).digest('hex') }], ...over,
    },
  })
  return { person, conversation, row }
}

describe('who may see an artefact (security rules 1 and 10) @SC-2246', () => {
  it('lists and shows it to whoever can read its conversation', async () => {
    const { person, conversation } = await published()
    const list = await getConversationArtefacts({ conversationId: conversation.id }, as(person))
    expect(list.artefacts.map(a => a.id)).toEqual([ID])
    expect(await getArtefact({ artefactId: ID }, as(person))).toMatchObject({ id: ID, kind: 'page', state: 'shown', mayChange: true })
  })

  it('tells anyone else it does not exist: no list, no view, no ticket, no copy', async () => {
    const { conversation } = await published()
    const stranger = await createUserWithRole('MEMBER')
    await expect(getConversationArtefacts({ conversationId: conversation.id }, as(stranger))).rejects.toMatchObject({ statusCode: 404 })
    await expect(getArtefact({ artefactId: ID }, as(stranger))).rejects.toMatchObject({ statusCode: 404 })
    await expect(openArtefact({ artefactId: ID }, as(stranger))).rejects.toMatchObject({ statusCode: 404 })
    await expect(copyArtefactTo({ artefactId: ID, place: { type: 'user', id: stranger.id }, folder: 'files' }, as(stranger)))
      .rejects.toMatchObject({ statusCode: 404 })
  })

  it("hides an artefact of a place's channel from a reader who cannot access that place", async () => {
    const { person, conversation } = await published()
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: 'project:not-theirs' } })
    await prisma.conversationArtefact.update({ where: { id: ID }, data: { channelId: channel.id } })
    expect((await getConversationArtefacts({ conversationId: conversation.id }, as(person))).artefacts).toEqual([])
    await expect(getArtefact({ artefactId: ID }, as(person))).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('a ticket needs a live record naming exactly the published set (security rules 6 and 9) @SC-2247', () => {
  it('is live for the set the record names, and not after a delete or another publish', async () => {
    const { conversation } = await published()
    const ref = { space: 'conversation' as const, conversation: conversation.id, kind: 'artefact' as const, item: CONTENT }
    expect(await isLiveArtefactRef(ref)).toBe(true)
    expect(await isLiveArtefactRef({ ...ref, path: 'index.html' })).toBe(true)
    expect(await isLiveArtefactRef({ ...ref, path: 'other.css' })).toBe(false)
    expect(await isLiveArtefactRef({ ...ref, item: `${ID}_00000002` })).toBe(false)
    await prisma.conversationArtefact.update({ where: { id: ID }, data: { deletedAt: new Date() } })
    expect(await isLiveArtefactRef(ref)).toBe(false)
  })

  it('a folder in the store with no record has none, and the sweep may remove it', async () => {
    const { conversation } = await published()
    expect(await artefactItemsRecorded(conversation.id, 'artefact', [CONTENT, `${ID}_0000000f`, 'stray'])).toEqual(new Set([CONTENT]))
    expect(await artefactItemsRecorded(conversation.id, 'attachment', ['x'])).toEqual(new Set(['x']))
  })
})

describe('Recently deleted (section 7) @SC-2249', () => {
  it('a member deletes and restores it; a deleted one opens as deleted', async () => {
    const { person, conversation } = await published()
    await deleteArtefact({ artefactId: ID }, as(person))
    const list = await getConversationArtefacts({ conversationId: conversation.id }, as(person))
    expect(list.artefacts).toEqual([])
    expect(list.recentlyDeleted.map(a => a.id)).toEqual([ID])
    expect(await openArtefact({ artefactId: ID }, as(person))).toEqual({ state: 'deleted' })
    await restoreArtefact({ artefactId: ID }, as(person))
    expect((await getConversationArtefacts({ conversationId: conversation.id }, as(person))).artefacts.map(a => a.id)).toEqual([ID])
  })

  it("hq's daily job removes it 30 days on, its files and then its row", async () => {
    await published({ deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) })
    expect(await clearRecentlyDeleted()).toBe(1)
    expect(await prisma.conversationArtefact.count()).toBe(0)
  })
})

describe('Copy to… (section 8, security rule 14) @SC-2250', () => {
  it('refuses a place other than its source place, even one the person works in, with the reason', async () => {
    const { person } = await published()
    const project = await createProject()
    await prisma.projectMember.create({ data: { projectId: project.id, userId: person.id, role: 'MEMBER' } as never })
    await expect(copyArtefactTo({ artefactId: ID, place: { type: 'project', id: project.id }, folder: 'files' }, as(person)))
      .rejects.toMatchObject({ statusCode: 403, message: expect.stringContaining('share it first') })
  })

  it("asks the site for a new folder named after the title, inside the chosen folder, and answers the folder it made", async () => {
    const { person } = await published({ title: 'Storefront 2.0 / Launch' })
    site.place.mockReset().mockResolvedValue({ ok: true, folder: 'files/designs/Storefront 2.0 - Launch (2)', files: [{ path: 'index.html', as: 'index.html' }] })
    const done = await copyArtefactTo({ artefactId: ID, place: { type: 'user', id: person.id }, folder: 'files/designs' }, as(person))
    expect(site.place).toHaveBeenCalledWith('site-1', {
      artefactId: ID, into: { kind: 'folder', ownerType: 'user', ownerId: person.id, to: 'files/designs', inFolderNamed: 'Storefront 2.0 - Launch' },
    }, expect.any(Array))
    expect(done).toEqual({ folder: 'files/designs/Storefront 2.0 - Launch (2)', files: [{ path: 'index.html', as: 'index.html' }] })
  })

  it("refuses a folder outside the place's Files, workspaces and tasks", async () => {
    const { person } = await published()
    for (const folder of ['members/someone', 'clones/x', '../knowledge', '/etc']) {
      await expect(copyArtefactTo({ artefactId: ID, place: { type: 'user', id: person.id }, folder }, as(person)))
        .rejects.toMatchObject({ statusCode: 400 })
    }
  })
})
