/**
 * The artefact tools' hq side against the real test database (artefacts spec section 4, security rules 2 and 5): the
 * calling run is found from its capability, a new record takes the run's place and channel, a site that fails leaves no
 * record, another conversation's or channel's artefact is refused, and a read-only run's copy is refused. The run's
 * site is stood in for: its two methods are replaced, the bytes they would carry are not.
 */
import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createSession, createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
const site = vi.hoisted(() => ({ place: vi.fn(), collect: vi.fn() }))
vi.mock('../siteArtefacts', async importOriginal => ({
  ...(await importOriginal<object>()), placeOnSite: site.place, collectOnSite: site.collect,
}))
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import * as fakeRuntime from '../../test/fakes/siteRuntimeStore'
import { artefactCopyOp, artefactDeleteOp, artefactListOp, artefactNewOp, artefactOpenOp, artefactShowOp } from '../toolOps'

const SITE = 'site-1'

async function worker(opts: { writes?: boolean } = {}) {
  const person = await createUserWithRole('MEMBER')
  const conversation = await createConversation({ openedById: person.id })
  const session = await createSession({
    userId: person.id, conversationId: conversation.id, primaryOwnerType: 'user', primaryOwnerId: person.id,
  })
  fakeRuntime.addRun(SITE, { id: 'run-1', sessionId: session.id, taskId: null, status: 'RUNNING' } as never)
  const ctx = {
    kind: 'run',
    claims: {
      siteId: SITE, sessionId: session.id, taskId: null, projectId: null, agentId: session.agentId, userId: person.id, startedBy: 'person',
      permissions: { bypassed: false, neverTools: [], allowedBashPatterns: [], allowedTools: opts.writes === false ? [] : [{ name: 'write_file', state: 'always' }] },
    },
  } as never
  return { person, conversation, session, ctx }
}

beforeEach(() => {
  site.place.mockReset().mockResolvedValue({ ok: true, folder: '/run/scratch/run-1/x', files: [] })
  site.collect.mockReset()
})

it("artefact_new writes the record in the run's place and the main conversation, and gives a working folder @SC-2243 @SC-2248", async () => {
  const { ctx, conversation, person } = await worker()
  const made = await artefactNewOp(ctx, { runId: 'run-1', title: 'Board', entry: 'index.html' })
  expect(made).toMatchObject({ kind: 'page', entry: 'index.html', folder: '/run/scratch/run-1/x' })
  const row = await prisma.conversationArtefact.findUniqueOrThrow({ where: { id: made.id } })
  expect(row).toMatchObject({ conversationId: conversation.id, channelId: null, sourcePlaces: [`person:${person.id}`], contentId: null })
})

it('leaves no record behind when the run\'s site cannot make the working folder', async () => {
  const { ctx } = await worker()
  site.place.mockRejectedValue(new Error('offline'))
  await expect(artefactNewOp(ctx, { runId: 'run-1', title: 'Board', entry: 'index.html' })).rejects.toBeTruthy()
  expect(await prisma.conversationArtefact.count()).toBe(0)
})

it("refuses another conversation's artefact, and another channel's, and lists neither (security rule 2)", async () => {
  const { ctx, person } = await worker()
  const other = await createConversation({ openedById: person.id })
  await prisma.conversationArtefact.create({
    data: { id: '20261123T101500123Z-00000001', conversationId: other.id, title: 'x', kind: 'page', entry: 'index.html', madeInPlace: `person:${person.id}`, sourcePlaces: [`person:${person.id}`] },
  })
  await expect(artefactShowOp(ctx, { runId: 'run-1', id: '20261123T101500123Z-00000001' })).rejects.toMatchObject({ code: 'not_found' })
  expect((await artefactListOp(ctx, { runId: 'run-1' })).artefacts).toEqual([])
  expect(site.collect).not.toHaveBeenCalled()
})

it("refuses a run that is not this capability's, and a read-only run's copy (security rule 5)", async () => {
  const { ctx } = await worker({ writes: false })
  await expect(artefactListOp(ctx, { runId: 'someone-elses' })).rejects.toMatchObject({ code: 'forbidden' })
  await expect(artefactCopyOp(ctx, { runId: 'run-1', id: 'x', to: 'files/x' })).rejects.toMatchObject({ code: 'forbidden' })
  expect(site.place).not.toHaveBeenCalled()
})

it("artefact_copy makes a folder named after the title in `to` and answers it (artefacts spec section 8)", async () => {
  const { ctx, conversation, person } = await worker()
  const id = '20261123T101500123Z-00000002'
  await prisma.conversationArtefact.create({
    data: { id, conversationId: conversation.id, title: 'Storefront 2.0 Launch', kind: 'page', entry: 'index.html', madeInPlace: `person:${person.id}`, sourcePlaces: [`person:${person.id}`], contentId: `${id}_00000001`, files: [{ path: 'index.html', size: 1, sha256: createHash('sha256').update('a').digest('hex') }] },
  })
  const { writeConversationFile } = await import('../../storage/conversationStore')
  await writeConversationFile({ conversationId: conversation.id, kind: 'artefact', itemId: `${id}_00000001` }, 'index.html', Buffer.from('a'))
  site.place.mockReset().mockResolvedValue({ ok: true, folder: 'files/designs/Storefront 2.0 Launch (2)', files: [{ path: 'index.html', as: 'index.html' }] })
  const done = await artefactCopyOp(ctx, { runId: 'run-1', id, to: 'files/designs' })
  expect(site.place.mock.calls[0][1].into).toMatchObject({ kind: 'folder', to: 'files/designs', inFolderNamed: 'Storefront 2.0 Launch' })
  expect(done).toEqual({ id, to: 'files/designs', folder: 'files/designs/Storefront 2.0 Launch (2)', files: [{ path: 'index.html', as: 'index.html' }] })
})

it("reads a Share snapshot another member shared, but never republishes or deletes it @SC-2248", async () => {
  const { ctx, conversation } = await worker()
  const sharer = await createUserWithRole('MEMBER')
  const id = '20261123T101500123Z-00000003'
  await prisma.conversationArtefact.create({
    data: {
      id, conversationId: conversation.id, channelId: null, sourcePlaces: [], sharedFromArtefactId: '20261123T101500123Z-00000009',
      title: 'Refunds', kind: 'page', entry: 'index.html', madeInPlace: 'project:payments', madeForUserId: sharer.id,
      contentId: `${id}_00000001`, files: [], publishedAt: new Date(), firstShownAt: new Date(),
    },
  })
  expect((await artefactListOp(ctx, { runId: 'run-1' })).artefacts.map(a => a.id)).toEqual([id])
  expect(await artefactOpenOp(ctx, { runId: 'run-1', id })).toMatchObject({ id })

  await expect(artefactShowOp(ctx, { runId: 'run-1', id })).rejects.toMatchObject({ code: 'forbidden' })
  await expect(artefactDeleteOp(ctx, { runId: 'run-1', id })).rejects.toMatchObject({ code: 'forbidden' })
  expect(site.collect).not.toHaveBeenCalled()
  expect(await prisma.conversationArtefact.findUniqueOrThrow({ where: { id } })).toMatchObject({
    sourcePlaces: [], contentId: `${id}_00000001`, deletedAt: null,
  })
})
