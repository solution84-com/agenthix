/**
 * Declining a conversation run's tool request starts the conversation's next run, told what was declined, and that
 * run acts as its person in the project: it starts only for someone who may work there (adr-0102; spaces spec S18).
 * A Viewer, someone taken out of the project, or a closed project declines the request, which ends the run, and
 * starts nothing. The runs live on the site, held by the siteRuntimeStore fake; membership and dispatch are real.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ensureHqSigningKey } from '../../server/identity/signingKeyService'
import { prisma } from '../../test/db'
import { ctxFor, makeChatRun, makeUser, privateProject, platformPackage, siteIdOf, makeTaskRun } from './manifestFixtures'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../storage/workspaceStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../storage/workspaceStore')>()
  return { ...actual, listWorkspacesByOwner: vi.fn().mockResolvedValue([]) }
})
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { rejectManifest } from '../manifestActions'
import * as siteStore from '../../test/fakes/siteRuntimeStore'

beforeEach(async () => {
  vi.mocked(siteStore.dispatchRun).mockClear()
  await ensureHqSigningKey()
  await platformPackage()
})

async function chatInProject(role: 'MEMBER' | 'VIEWER' | null) {
  const owner = await makeUser()
  const project = await privateProject(role ? [owner] : [], {}, role ?? 'MEMBER')
  const made = await makeChatRun(owner, project)
  return { owner, project, ...made }
}

const decline = (runId: string, sessionId: string, userId: string) =>
  rejectManifest({ runId, sessionId, reason: 'not that' }, ctxFor(userId))

describe("declining a conversation run's request starts its next run only for someone who may work in the project", () => {
  it("a Member's decline starts the next run", async () => {
    const { owner, session, run } = await chatInProject('MEMBER')
    await expect(decline(run.id, session.id, owner.id)).resolves.toEqual({ ok: true })
    expect(run.manifestStatus).toBe('REJECTED')
    expect(siteStore.dispatchRun).toHaveBeenCalledTimes(1)
  })

  it("a Viewer's decline ends the run and starts nothing", async () => {
    const { owner, session, run } = await chatInProject('VIEWER')
    await expect(decline(run.id, session.id, owner.id)).resolves.toEqual({ ok: true })
    expect(run.manifestStatus).toBe('REJECTED')
    expect(siteStore.dispatchRun).not.toHaveBeenCalled()
  })

  it('the decline of someone taken out of the project ends the run and starts nothing', async () => {
    const { owner, session, run } = await chatInProject(null)
    await expect(decline(run.id, session.id, owner.id)).resolves.toEqual({ ok: true })
    expect(run.manifestStatus).toBe('REJECTED')
    expect(siteStore.dispatchRun).not.toHaveBeenCalled()
  })

  it('a decline in a closed project ends the run and starts nothing', async () => {
    const { owner, project, session, run } = await chatInProject('MEMBER')
    await prisma.project.update({ where: { id: project.id }, data: { closedAt: new Date() } })
    await expect(decline(run.id, session.id, owner.id)).resolves.toEqual({ ok: true })
    expect(run.manifestStatus).toBe('REJECTED')
    expect(siteStore.dispatchRun).not.toHaveBeenCalled()
  })
})

describe("declining a request of a run sent into a task's session starts its next run only for its sender, if they may work there", () => {
  /** A run a message into the task's session started, on behalf of `sender`, waiting on a request. */
  async function messageRun(senderRole: 'MEMBER' | 'VIEWER' | null) {
    const answerer = await makeUser()
    const sender = await makeUser()
    const project = await privateProject([answerer])
    if (senderRole) await prisma.projectMember.create({ data: { projectId: project.id, userId: sender.id, role: senderRole } })
    const { agent, session } = await makeTaskRun({ project })
    const run = siteStore.addRun(await siteIdOf(project), {
      id: `msg-run-${senderRole ?? 'gone'}`, sessionId: session.id, agentId: agent.id, taskId: null, status: 'RUNNING',
      manifestStatus: 'PENDING_APPROVAL', pendingManifest: { summary: 'x', tools: [{ name: 'Bash' }], bashPatterns: [] },
      metadata: { dispatch: { onBehalfOfUserId: sender.id } },
    } as never)
    return { answerer, session, run }
  }

  it('a sender who works there: the next run starts as theirs', async () => {
    const { answerer, session, run } = await messageRun('MEMBER')
    await expect(decline(run.id, session.id, answerer.id)).resolves.toEqual({ ok: true })
    expect(siteStore.dispatchRun).toHaveBeenCalledTimes(1)
  })

  it.each([['made a Viewer', 'VIEWER' as const], ['taken out of the project', null]])(
    'a sender %s: the run ends and nothing starts', async (_what, role) => {
      const { answerer, session, run } = await messageRun(role)
      await expect(decline(run.id, session.id, answerer.id)).resolves.toEqual({ ok: true })
      expect(run.manifestStatus).toBe('REJECTED')
      expect(siteStore.dispatchRun).not.toHaveBeenCalled()
    })
})
