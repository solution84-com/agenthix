/**
 * The agent's code-work tools check, at each call, that the person the run is for may still work in the run's
 * project (adr-0101, adr-0102; spaces spec S18), against the real test database: a Member's run commits and updates
 * from main; a Viewer's or a removed person's is refused before the site is asked; and a person made a Viewer or
 * taken out between two calls stops the next one. The site's answers are replaced: they leave hq.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteMethodName } from '@agenthix/core'
import { prisma } from '../../test/db'
import { createAgent, createProject, createTestTask, createUserWithRole, ensureExecutionSite, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../storage/repoAttachmentService', () => ({ getAttachment: vi.fn(async () => null) }))
vi.mock('../../conversations/coordinator/notify', () => ({ notifyCard: vi.fn(async () => {}) }))
vi.mock('../../conversations/coordinator/events', () => ({ conversationEvents: { message: vi.fn(), operation: vi.fn(), operationLines: vi.fn() } }))
const workspaceRow = vi.hoisted(() => ({ current: null as null | Record<string, unknown> }))
vi.mock('../../storage/workspaceStore', async () => {
  const actual = await vi.importActual<object>('../../storage/workspaceStore')
  return { ...actual, getWorkspace: vi.fn(async (id: string) => (workspaceRow.current?.id === id ? workspaceRow.current : null)) }
})
const site = vi.hoisted(() => ({ calls: [] as { method: string; params: Record<string, unknown> }[], answer: {} as Record<string, (p: Record<string, unknown>) => unknown> }))
vi.mock('../siteCalls', () => ({
  siteCall: vi.fn(async (_siteId: string, method: SiteMethodName, params: Record<string, unknown>) => {
    site.calls.push({ method, params })
    const answer = site.answer[method]
    if (!answer) throw new Error(`no answer for ${method}`)
    return answer(params)
  }),
}))

import * as runtime from '../../test/fakes/siteRuntimeStore'
import { prepareCodeWork } from '../codeWorkDispatch'
import { __resetStartingForTests } from '../working'
import { commitOp, updateFromMainOp } from '../agentTools'

const MAIN = 'a'.repeat(40)
const TIP = 'b'.repeat(40)

let logicalSiteId: string
let member: { id: string }
let projectId: string
let workspaceId: string
let n = 0

const callsOf = (method: string) => site.calls.filter(c => c.method === method)

beforeEach(async () => {
  site.calls.length = 0
  site.answer = {
    'branch.list': () => ({ main: { name: 'main', head: MAIN, versions: 1 }, branches: [], overflow: false }),
    'branch.create': (p) => ({ branch: p.branch, copyId: p.copyId, head: MAIN, base: MAIN }),
    'branch.commit': () => ({ committed: true, commit: TIP, files: 1, back: { head: TIP, previous: MAIN, moved: true, backup: null } }),
    'branch.updateFromMain': () => ({ outcome: 'updated', commit: TIP, fastForward: false, back: { head: TIP, previous: MAIN, moved: true, backup: null } }),
  }
  __resetStartingForTests()
  runtime.reset()
  const s = await ensureExecutionSite()
  logicalSiteId = s.siteId
  member = await createUserWithRole('MEMBER')
  const project = await createProject({ name: 'Shop', slug: `shop-standing-${++n}` })
  projectId = project.id
  await joinProjectAs(projectId, member.id, 'MEMBER')
  workspaceId = `ws-standing-${n}`
  await prisma.workspacePlacement.create({ data: { workspaceId, siteId: s.id } })
  workspaceRow.current = { id: workspaceId, name: 'shop-app', ownerType: 'project', ownerId: projectId, siteId: logicalSiteId, allowedTools: null }
})

/** A run of a task on its branch, on behalf of the member. */
async function runOnBranch() {
  const agent = await createAgent({ name: 'Kernel' })
  const task = await createTestTask({ data: { title: 'Add a login page', projectId, number: ++n, onBehalfOfUserId: member.id, workspaceId, assignedAgentId: agent.id } })
  const made = await prepareCodeWork({
    work: { taskId: task.id }, workspaceId, owner: { type: 'project' as const, id: projectId }, personId: member.id, agentId: agent.id,
    nameFrom: 'Add a login page', runSiteId: logicalSiteId,
  })
  made!.release()
  const session = await prisma.agentSession.create({ data: { userId: member.id, agentId: agent.id, taskId: task.id, sessionType: 'task' } })
  runtime.addRun(logicalSiteId, { id: 'run-1', sessionId: session.id, taskId: task.id, agentId: agent.id, status: 'RUNNING' })
  const claims = { siteId: logicalSiteId, sessionId: session.id, taskId: task.id, agentId: agent.id, userId: member.id, projectId, onBehalfOfUserId: null }
  const ctx = { kind: 'run' as const, claims: claims as never }
  return {
    commit: () => commitOp(ctx, { message: 'Add the login form', runId: 'run-1' }),
    update: () => updateFromMainOp(ctx, { runId: 'run-1' }),
  }
}

const makeViewer = () => prisma.projectMember.update({ where: { projectId_userId: { projectId, userId: member.id } }, data: { role: 'VIEWER' } })
const removeMember = () => prisma.projectMember.delete({ where: { projectId_userId: { projectId, userId: member.id } } })
const closeProject = () => prisma.project.update({ where: { id: projectId }, data: { closedAt: new Date() } })

describe("commit and update_from_main check that the run's person may work in its project, at each call", () => {
  it("a Member's run commits and updates from main", async () => {
    const run = await runOnBranch()
    await expect(run.commit()).resolves.toMatchObject({ committed: true })
    await expect(run.update()).resolves.toMatchObject({ updated: true })
  })

  it.each([
    ['its Viewer', makeViewer],
    ['taken out of it', removeMember],
    ['in it, closed', closeProject],
  ])('the run of a person %s is refused before the site is asked', async (_who, change) => {
    const run = await runOnBranch()
    await change()
    await expect(run.commit()).rejects.toMatchObject({ code: 'forbidden', message: expect.stringContaining('Nothing was changed.') })
    await expect(run.update()).rejects.toMatchObject({ code: 'forbidden' })
    expect(callsOf('branch.commit')).toHaveLength(0)
    expect(callsOf('branch.updateFromMain')).toHaveLength(0)
  })

  it.each([
    ['made a Viewer', makeViewer],
    ['taken out of the project', removeMember],
  ])('a person %s between two commits stops the second', async (_what, change) => {
    const run = await runOnBranch()
    await run.commit()
    await change()
    await expect(run.commit()).rejects.toMatchObject({ code: 'forbidden' })
    expect(callsOf('branch.commit')).toHaveLength(1)
  })
})
