/**
 * The artefact tools that write and `comments_reply` check, at each call, that the person the run is for may still
 * work in the run's project (adr-0101, adr-0102; spaces spec S18), against the real test database: a Member's run
 * goes on to the tool's own work; a Viewer's or a removed person's is refused before anything is made or posted.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createProject, createSession, createUserWithRole, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../conversations/coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))
const site = vi.hoisted(() => ({ place: vi.fn(), collect: vi.fn() }))
vi.mock('../siteArtefacts', async importOriginal => ({
  ...(await importOriginal<object>()), placeOnSite: site.place, collectOnSite: site.collect,
}))
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import * as fakeRuntime from '../../test/fakes/siteRuntimeStore'
import { artefactNewOp } from '../toolOps'
import { commentsReplyOp } from '../../comments/toolOps'

const SITE = 'site-1'
let n = 0

/** A worker's run in a project for a person who is its Member. */
async function projectWorker() {
  const person = await createUserWithRole('MEMBER')
  const project = await createProject({ name: 'Shop', slug: `shop-worker-${++n}` })
  await joinProjectAs(project.id, person.id, 'MEMBER')
  const conversation = await createConversation({ openedById: person.id })
  const session = await createSession({
    userId: person.id, conversationId: conversation.id, primaryOwnerType: 'project', primaryOwnerId: project.id,
  })
  fakeRuntime.addRun(SITE, { id: 'run-1', sessionId: session.id, taskId: null, status: 'RUNNING' } as never)
  const ctx = {
    kind: 'run',
    claims: {
      siteId: SITE, sessionId: session.id, taskId: null, projectId: project.id, agentId: session.agentId, userId: person.id, startedBy: 'person',
      permissions: { bypassed: false, neverTools: [], allowedBashPatterns: [], allowedTools: [{ name: 'write_file', state: 'always' }] },
    },
  } as never
  const where = { projectId_userId: { projectId: project.id, userId: person.id } }
  return {
    ctx,
    makeViewer: () => prisma.projectMember.update({ where, data: { role: 'VIEWER' } }),
    remove: () => prisma.projectMember.delete({ where }),
  }
}

beforeEach(() => {
  site.place.mockReset().mockResolvedValue({ ok: true, folder: '/run/scratch/run-1/x', files: [] })
  site.collect.mockReset()
})

describe("artefact_new checks that the run's person may work in its project", () => {
  it("a Member's run makes the artefact", async () => {
    const w = await projectWorker()
    await expect(artefactNewOp(w.ctx, { runId: 'run-1', title: 'Board', entry: 'index.html' })).resolves.toMatchObject({ kind: 'page' })
    expect(await prisma.conversationArtefact.count()).toBe(1)
  })

  it.each([['its Viewer', 'makeViewer' as const], ['taken out of it', 'remove' as const]])(
    'the run of a person %s is refused, and nothing is made', async (_who, change) => {
      const w = await projectWorker()
      await w[change]()
      await expect(artefactNewOp(w.ctx, { runId: 'run-1', title: 'Board', entry: 'index.html' }))
        .rejects.toMatchObject({ code: 'forbidden', message: expect.stringContaining('Nothing was changed.') })
      expect(await prisma.conversationArtefact.count()).toBe(0)
      expect(site.place).not.toHaveBeenCalled()
    })
})

describe("comments_reply checks that the run's person may work in its project", () => {
  const reply = (ctx: never) => commentsReplyOp(ctx, { runId: 'run-1', id: '20261123T101500123Z-00000000', words: 'Done.' })

  it("a Member's run goes on to the tool's own answer", async () => {
    const w = await projectWorker()
    await expect(reply(w.ctx)).resolves.toEqual({ answer: 'not found' })
  })

  it.each([['its Viewer', 'makeViewer' as const], ['taken out of it', 'remove' as const]])(
    'the run of a person %s is refused, and nothing is posted', async (_who, change) => {
      const w = await projectWorker()
      await w[change]()
      await expect(reply(w.ctx)).rejects.toMatchObject({ code: 'forbidden' })
      expect(await prisma.commentReply.count()).toBe(0)
    })
})
