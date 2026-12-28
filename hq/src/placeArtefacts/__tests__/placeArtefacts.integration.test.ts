/**
 * A project's own artefacts and the status updates, through a person's connection, against the real test database and
 * a real store: who reaches them, a save on a changed version, an upload, and what the sweep and the clearing remove.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { prisma } from '../../test/db'
import { createProject, createUserWithRole, joinProjectAs } from '../../test/factories'
import { clearRecentlyDeleted } from '../../artefacts/clearing'
import { generateConnectionToken } from '../../connections/connectionToken'
import { conversationTicketDeps, issueConversationFileTicket } from '../../relays/conversationTickets'
import { sweepConversationStore, prismaSweepDeps } from '../../storage/conversationStore'
import type { CallerContext, ConnectionGrant } from '../../server/controlplane/types'
import type { ConnectionGroup } from '../../shared/connections'
import { clearOldUploads, placeClearingDeps } from '../clearing'
import { holderOf } from '../holder'
import { openPlaceArtefactDeps } from '../tickets'
import {
  listArtefactsOp, publishArtefactOp, readArtefactOp, readStatusOp, startArtefactUploadOp, writeStatusOp,
} from '../toolOps'
import { keepUploaded, uploadOfToken } from '../uploads'

const DAY = 24 * 60 * 60 * 1000
const page = (text: string) => [{ path: 'index.html', text }]
const code = (p: Promise<unknown>) => p.then(() => 'done', (e: { code?: string; statusCode?: number }) => e.code ?? e.statusCode)
const through = (userId: string, over: Partial<ConnectionGrant> = {}): CallerContext => ({
  kind: 'connection',
  connection: { connectionId: 'c1', name: 'Planner tool', userId, role: 'MEMBER', groups: new Set<ConnectionGroup>(['read_pages', 'write_pages']), projectIds: null, ...over },
})
const folder = (holder: string, contentId: string) =>
  path.join(fs.realpathSync(process.env.HQ_STORAGE_ROOT as string), 'conversations', holder, 'artefacts', contentId)

async function world() {
  const [avery, viewer, planner, stranger] = await Promise.all([1, 2, 3, 4].map(() => createUserWithRole('MEMBER')))
  const project = await createProject({ accessLevel: 'PRIVATE' })
  const other = await createProject({ accessLevel: 'PRIVATE' })
  await joinProjectAs(project.id, avery!.id, 'MEMBER')
  await joinProjectAs(other.id, avery!.id, 'MEMBER')
  await joinProjectAs(project.id, viewer!.id, 'VIEWER')
  await joinProjectAs(project.id, planner!.id, 'PLANNER')
  return { avery: avery!.id, viewer: viewer!.id, planner: planner!.id, stranger: stranger!.id, project: project.id, other: other.id }
}

describe("a project's own artefacts through a connection @SC-2666", () => {
  it('are published, listed, read and replaced, naming the connection and its person', async () => {
    const w = await world()
    const ctx = through(w.avery)
    const made = await publishArtefactOp(ctx, { projectId: w.project, title: 'Launch plan', files: page('<h1>One</h1>') })
    expect(made).toMatchObject({ title: 'Launch plan', kind: 'page', entry: 'index.html', files: [{ path: 'index.html', size: 12 }] })
    expect(made.writtenBy).toMatch(/^Planner tool, for /)
    expect((await listArtefactsOp(ctx, { projectId: w.project })).artefacts).toMatchObject([{ id: made.id, version: made.version, files: 1 }])
    expect(await readArtefactOp(ctx, { id: made.id })).toMatchObject({ text: '<h1>One</h1>', file: 'index.html' })

    const again = await publishArtefactOp(ctx, { projectId: w.project, id: made.id, version: made.version, files: page('<h1>Two</h1>') })
    expect(again).toMatchObject({ id: made.id, title: 'Launch plan' })
    expect(again.version).not.toBe(made.version)
    expect(fs.existsSync(folder(holderOf({ kind: 'project', id: w.project }), made.version))).toBe(false)
  })

  it('are never replaced from an old version, or with none, and what is there stays', async () => {
    const w = await world()
    const ctx = through(w.avery)
    const made = await publishArtefactOp(ctx, { projectId: w.project, title: 'Plan', files: page('one') })
    const two = await publishArtefactOp(ctx, { projectId: w.project, id: made.id, version: made.version, files: page('two') })
    for (const version of [made.version, undefined]) {
      expect(await code(publishArtefactOp(ctx, { projectId: w.project, id: made.id, version, files: page('three') }))).toBe('conflict')
    }
    const both = await Promise.all(['a', 'b'].map(t => code(publishArtefactOp(ctx, { projectId: w.project, id: made.id, version: two.version, files: page(t) }))))
    expect(both.sort()).toEqual(['conflict', 'done'])
  })

  it('keep the files a publish leaves out, lose one only by its name, and are replaced whole when asked', async () => {
    const w = await world()
    const ctx = through(w.avery)
    const about = { projectId: w.project }
    const made = await publishArtefactOp(ctx, { ...about, title: 'Stock', files: [...page('<h1>Stock</h1>'), { path: 'data.json', text: '1' }, { path: 'old.json', text: '0' }] })
    const paths = (a: { files: { path: string }[] }) => a.files.map(f => f.path)
    const text = async (file: string) => (await readArtefactOp(ctx, { id: made.id, file })).text
    const send = (version: string, args: object) => publishArtefactOp(ctx, { ...about, id: made.id, version, ...args })

    const two = await send(made.version, { files: [{ path: 'data.json', text: '22' }] })
    expect(paths(two)).toEqual(['data.json', 'index.html', 'old.json'])
    expect([await text('data.json'), await text('index.html'), await text('old.json')]).toEqual(['22', '<h1>Stock</h1>', '0'])
    expect(two).toMatchObject({ title: 'Stock', entry: 'index.html' })

    const refused: object[] = [
      { remove: ['gone.json'] }, { remove: ['index.html'] }, { files: [{ path: 'old.json', text: '1' }], remove: ['old.json'] },
      { files: page('x'), remove: ['old.json'], replaceAll: true }, {},
    ]
    for (const args of refused) expect(await code(send(two.version, args))).toBe('invalid')
    expect(await code(send(made.version, { files: [{ path: 'data.json', text: '3' }] }))).toBe('conflict')
    expect(await text('data.json')).toBe('22')

    const three = await send(two.version, { remove: ['old.json'] })
    expect(paths(three)).toEqual(['data.json', 'index.html'])
    const four = await send(three.version, { files: [{ path: 'stock.html', text: 'S' }], remove: ['index.html'], entry: 'stock.html' })
    expect(paths(four)).toEqual(['data.json', 'stock.html'])
    expect(paths(await send(four.version, { files: [{ path: 'stock.html', text: 'All' }], replaceAll: true }))).toEqual(['stock.html'])
    expect(await code(publishArtefactOp(ctx, { ...about, title: 'New', files: page('x'), remove: ['index.html'] }))).toBe('invalid')
  })

  it('send two data files at the same moment: one is published, the other is told, and neither is mixed', async () => {
    const w = await world()
    const ctx = through(w.avery)
    const made = await publishArtefactOp(ctx, { projectId: w.project, title: 'Stock', files: [...page('p'), { path: 'a.json', text: '0' }, { path: 'b.json', text: '0' }] })
    const both = await Promise.all(['a.json', 'b.json'].map(path => code(publishArtefactOp(ctx, { projectId: w.project, id: made.id, version: made.version, files: [{ path, text: '1' }] }))))
    expect(both.sort()).toEqual(['conflict', 'done'])
    const texts = await Promise.all(['a.json', 'b.json'].map(async file => (await readArtefactOp(ctx, { id: made.id, file })).text))
    expect(texts.sort()).toEqual(['0', '1'])
  })

  it('are for those who work in the project, and a limited connection reaches only its projects', async () => {
    const w = await world()
    const made = await publishArtefactOp(through(w.avery), { projectId: w.project, title: 'Plan', files: page('one') })
    await writeStatusOp(through(w.avery), { projectId: w.project, files: page('status') })
    const outside = [through(w.viewer), through(w.planner), through(w.stranger), through(w.avery, { projectIds: [w.other] })]
    for (const ctx of outside) {
      expect(await code(listArtefactsOp(ctx, { projectId: w.project }))).toBe('not_found')
      expect(await code(readArtefactOp(ctx, { id: made.id }))).toBe('not_found')
      expect(await code(readStatusOp(ctx, { projectId: w.project }))).toBe('not_found')
      expect(await code(publishArtefactOp(ctx, { projectId: w.project, title: 'Mine', files: page('x') }))).toBe('not_found')
      expect(await code(startArtefactUploadOp(ctx, { projectId: w.project }))).toBe('not_found')
    }
    // Named through a project it does reach, another project's artefact isn't there either.
    expect(await code(publishArtefactOp(through(w.avery), { projectId: w.other, id: made.id, version: made.version, files: page('x') }))).toBe('not_found')
  })

  it('are read and not changed in a closed project', async () => {
    const w = await world()
    const made = await publishArtefactOp(through(w.avery), { projectId: w.project, title: 'Plan', files: page('one') })
    await prisma.project.update({ where: { id: w.project }, data: { closedAt: new Date() } })
    expect(await readArtefactOp(through(w.avery), { id: made.id })).toMatchObject({ text: 'one' })
    expect(await code(writeStatusOp(through(w.avery), { projectId: w.project, files: page('x') }))).toBe('forbidden')
  })

  it.each([
    ['a path out of its folder', { title: 'T', files: [{ path: '../x.html', text: '' }] }],
    ['no file it opens on', { title: 'T', files: [{ path: 'a.html', text: '' }, { path: 'b.html', text: '' }] }],
    ['no title', { files: page('x') }],
    ['neither files nor an upload', { title: 'T' }],
  ])('refuse %s, keeping nothing', async (_what, args) => {
    const w = await world()
    expect(await code(publishArtefactOp(through(w.avery), { projectId: w.project, ...args }))).toBe('invalid')
    expect(await prisma.placeArtefact.count({ where: { projectId: w.project } })).toBe(0)
  })
})

describe('a status update @SC-2666', () => {
  it('is one per place, kept out of the list, and a second first write is refused', async () => {
    const w = await world()
    const ctx = through(w.avery)
    expect(await readStatusOp(ctx, { projectId: w.project })).toMatchObject({ status: null })
    const both = await Promise.all(['a', 'b'].map(t => code(writeStatusOp(ctx, { projectId: w.project, files: page(t) }))))
    expect(both.sort()).toEqual(['conflict', 'done'])
    expect(await code(writeStatusOp(ctx, { projectId: w.project, files: page('c') }))).toBe('conflict')
    expect((await listArtefactsOp(ctx, { projectId: w.project })).artefacts).toEqual([])
    const { status } = await readStatusOp(ctx, { projectId: w.project })
    expect(await writeStatusOp(ctx, { projectId: w.project, version: status!.version, files: page('c') })).toMatchObject({ title: 'Status update' })
  })

  it("of a person is theirs alone, and out of a limited connection's reach", async () => {
    const w = await world()
    const made = await writeStatusOp(through(w.avery), { files: page('mine') })
    expect(await readStatusOp(through(w.avery), {})).toMatchObject({ status: { text: 'mine' } })
    expect(await readStatusOp(through(w.viewer), {})).toMatchObject({ status: null })
    expect(await code(readArtefactOp(through(w.viewer), { id: made.id }))).toBe('not_found')
    expect(await code(readStatusOp(through(w.avery, { projectIds: [w.project] }), {}))).toBe('forbidden')
  })

  it("of your space is its person's own, so naming the space is refused, as its artefacts are", async () => {
    const w = await world()
    await prisma.project.update({ where: { id: w.project }, data: { personalSpace: true, personalOwnerId: w.avery } })
    expect(await code(readStatusOp(through(w.avery), { projectId: w.project }))).toBe('invalid')
    expect(await code(writeStatusOp(through(w.avery), { projectId: w.project, files: page('x') }))).toBe('invalid')
    expect(await code(publishArtefactOp(through(w.avery), { projectId: w.project, title: 'x', files: page('x') }))).toBe('invalid')
  })

  it('written again after it was deleted takes its place', async () => {
    const w = await world()
    const made = await writeStatusOp(through(w.avery), { projectId: w.project, files: page('old') })
    await prisma.placeArtefact.update({ where: { id: made.id }, data: { deletedAt: new Date(), deletedById: w.avery } })
    expect(await writeStatusOp(through(w.avery), { projectId: w.project, files: page('new') })).toMatchObject({ id: made.id })
    expect(await readStatusOp(through(w.avery), { projectId: w.project })).toMatchObject({ status: { text: 'new' } })
  })
})

describe('an upload @SC-2666', () => {
  async function started() {
    const w = await world()
    const { tokenHash, tokenPrefix } = generateConnectionToken()
    const row = await prisma.personConnection.create({
      data: { userId: w.avery, name: 'Planner tool', tokenHash, tokenPrefix, expiresAt: new Date(Date.now() + DAY), canReadPages: true, canWritePages: true },
    })
    const ctx = through(w.avery, { connectionId: row.id })
    return { ...w, ctx, connectionId: row.id, up: await startArtefactUploadOp(ctx, { projectId: w.project }) }
  }

  it('carries files, pictures included, into one publish, and is gone after it', async () => {
    const s = await started()
    const upload = await uploadOfToken(`Bearer ${s.up.token}`)
    await keepUploaded(upload, 'index.html', Buffer.from('<img src="a.png">'))
    await keepUploaded(upload, 'a.png', new Uint8Array([0x89, 0x50, 0, 1]))
    expect(await code(keepUploaded(upload, 'a.png', new Uint8Array([1])))).toBe(409)
    expect(await code(keepUploaded(upload, '../a.png', new Uint8Array([1])))).toBe(400)
    const made = await publishArtefactOp(s.ctx, { projectId: s.project, title: 'Pictures', uploadId: s.up.uploadId })
    expect(made.files.map(f => f.path)).toEqual(['a.png', 'index.html'])
    expect(await readArtefactOp(s.ctx, { id: made.id, file: 'a.png' })).toMatchObject({ text: null })
    expect(await code(uploadOfToken(`Bearer ${s.up.token}`))).toBe(401)
    expect(await code(publishArtefactOp(s.ctx, { projectId: s.project, title: 'Again', uploadId: s.up.uploadId }))).toBe('not_found')
  })

  it("is refused once its hour is over, its connection is revoked, or to another connection or place", async () => {
    const s = await started()
    expect(await code(uploadOfToken(`Bearer ${s.up.token}`, new Date(Date.now() + 61 * 60 * 1000)))).toBe(401)
    expect(await code(uploadOfToken('Bearer ahx_up_other'))).toBe(401)
    expect(await code(publishArtefactOp(through(s.avery), { projectId: s.project, title: 'T', uploadId: s.up.uploadId }))).toBe('not_found')
    expect(await code(publishArtefactOp(s.ctx, { projectId: s.other, title: 'T', uploadId: s.up.uploadId }))).toBe('not_found')
    await prisma.personConnection.update({ where: { id: s.connectionId }, data: { revokedAt: new Date() } })
    expect(await code(uploadOfToken(`Bearer ${s.up.token}`))).toBe(403)
  })
})

describe('the store @SC-2666', () => {
  it('keeps what a record names and sweeps the rest, and a deleted one goes after 30 days', async () => {
    const w = await world()
    const ctx = through(w.avery)
    const kept = await publishArtefactOp(ctx, { projectId: w.project, title: 'Kept', files: page('kept') })
    const orphan = await publishArtefactOp(ctx, { projectId: w.project, title: 'Orphan', files: page('x') })
    const holder = holderOf({ kind: 'project', id: w.project })
    await prisma.placeArtefact.delete({ where: { id: orphan.id } })
    await sweepConversationStore(prismaSweepDeps, new Date(Date.now() + 1000), 0)
    expect(fs.existsSync(folder(holder, kept.version))).toBe(true)
    expect(fs.existsSync(folder(holder, orphan.version))).toBe(false)

    await prisma.placeArtefact.update({ where: { id: kept.id }, data: { deletedAt: new Date(Date.now() - 29 * DAY) } })
    expect(await clearRecentlyDeleted(new Date(), placeClearingDeps)).toBe(0)
    expect(await clearRecentlyDeleted(new Date(Date.now() + 2 * DAY), placeClearingDeps)).toBe(1)
    expect(fs.existsSync(folder(holder, kept.version))).toBe(false)
    expect(await prisma.placeArtefact.count({ where: { id: kept.id } })).toBe(0)
  })

  it('loses an upload a day after it was started, and a removed project\'s folder', async () => {
    const w = await world()
    const up = await startArtefactUploadOp(through(w.avery), { projectId: w.project })
    await keepUploaded({ id: up.uploadId, holder: holderOf({ kind: 'project', id: w.project }) }, 'a.txt', Buffer.from('a'))
    expect(await clearOldUploads()).toBe(0)
    expect(await clearOldUploads(new Date(Date.now() + 2 * DAY))).toBe(1)
    const made = await publishArtefactOp(through(w.avery), { projectId: w.other, title: 'T', files: page('x') })
    await prisma.project.delete({ where: { id: w.other } })
    await sweepConversationStore(prismaSweepDeps, new Date(Date.now() + 1000), 0)
    expect(fs.existsSync(folder(holderOf({ kind: 'project', id: w.other }), made.version))).toBe(false)
  })

  it('signs a ticket for exactly what the record names, and none once it is deleted', async () => {
    const w = await world()
    const made = await publishArtefactOp(through(w.avery), { projectId: w.project, title: 'Kept', files: page('kept') })
    const holder = holderOf({ kind: 'project', id: w.project })
    const issue = vi.fn(async () => ({ token: 't', expiresAt: 1 }))
    const deps = { ...openPlaceArtefactDeps().ticketDeps, hqRelayId: async () => 'relay', secret: () => 'a-secret-of-some-length-for-a-test', issue: issue as never }
    const ask = (item: string, over: Partial<ReturnType<typeof conversationTicketDeps>> = {}) => issueConversationFileTicket(
      { ref: { space: 'conversation', conversation: holder, kind: 'artefact', item }, person: w.avery, purpose: 'preview' }, { ...deps, ...over })
    expect(await ask(made.version)).toMatchObject({ token: 't' })
    await expect(ask('20261224T000000000Z-aaaa1111_00000001')).rejects.toMatchObject({ reason: 'no-record' })
    await prisma.placeArtefact.update({ where: { id: made.id }, data: { deletedAt: new Date() } })
    await expect(ask(made.version)).rejects.toMatchObject({ reason: 'no-record' })
  })
})
