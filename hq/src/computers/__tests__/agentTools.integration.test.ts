/** The agent's tools for its project's Computers, against Postgres: for the calling run's own project and person alone. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createProject, createSession, createTestTask, createUserWithRole, ensureExecutionSite, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import { addRun } from '../../test/fakes/siteRuntimeStore'
import type { CallerContext } from '../../server/controlplane/types'
import { computerInUseOp, listComputersOp, releaseComputerOp, startComputerOp } from '../agentTools'

const SITE = 'site-1'
let n = 0
let executionSiteId: string

async function runInProject(existing?: Awaited<ReturnType<typeof createProject>>) {
  const person = await createUserWithRole('MEMBER')
  n++
  const project = existing ?? await createProject({ name: 'Shop', slug: `shop-${n}`, executionSiteId } as any)
  await joinProjectAs(project.id, person.id, 'MEMBER')
  const conversation = await createConversation({ openedById: person.id })
  const session = await createSession({ userId: person.id, conversationId: conversation.id, primaryOwnerType: 'project', primaryOwnerId: project.id })
  const runId = `run-${n}`
  addRun(SITE, { id: runId, sessionId: session.id, taskId: null, status: 'RUNNING' } as never)
  const claims = {
    siteId: SITE, sessionId: session.id, taskId: null, projectId: project.id as string | null, agentId: session.agentId, userId: person.id, startedBy: 'person',
    permissions: { bypassed: false, neverTools: [], allowedBashPatterns: [], allowedTools: [{ name: 'start_computer', state: 'always' }] },
  }
  return { person, project, runId, claims, ctx: { kind: 'run', claims } as unknown as CallerContext }
}

beforeEach(async () => {
  await prisma.org.create({ data: { name: 'Org', computersOn: true } })
  executionSiteId = (await ensureExecutionSite()).id
})

describe("the agent's tools for Computers @SC-2650", () => {
  it('asks for one as the run\'s person and agent, and has it from then on', async () => {
    const { ctx, runId, project, person, claims } = await runInProject()
    expect(await computerInUseOp(ctx, { runId })).toEqual({ computerId: null })
    const asked = await startComputerOp(ctx, { runId })
    const row = await prisma.computer.findFirstOrThrow()
    expect(asked).toMatchObject({ joined: true, computer: { id: row.id, state: 'waiting', place: 1 }, folder: expect.stringMatching(/^~\/work\/chat-[a-z0-9]+$/) })
    expect(row).toMatchObject({ projectId: project.id, askedForUserId: person.id, askedByAgentId: claims.agentId })
    expect(await startComputerOp(ctx, { runId })).toMatchObject({ joined: true, computer: { id: row.id } })
    expect(await listComputersOp(ctx, { runId })).toEqual({ computers: [{ id: row.id, state: 'waiting', place: 1 }], most: 1 })
    expect(await computerInUseOp(ctx, { runId })).toMatchObject({ computerId: row.id, state: 'waiting', place: 1, work: { from: {} } })
    expect(await prisma.computerUse.findMany()).toMatchObject([{ computerId: row.id, sessionId: claims.sessionId, agentId: claims.agentId, forUserId: person.id }])
  })

  it('waits no longer once it gave the Computer up, or was told that it has none', async () => {
    const waiting = () => prisma.computerUse.count({ where: { waitedAt: { not: null } } })
    const { ctx, runId } = await runInProject()
    await startComputerOp(ctx, { runId })
    expect(await waiting()).toBe(1)
    await releaseComputerOp(ctx, { id: (await prisma.computer.findFirstOrThrow()).id, runId })
    expect(await waiting()).toBe(0)

    await startComputerOp(ctx, { runId })
    expect(await waiting()).toBe(1)
    await prisma.computer.updateMany({ where: { state: 'WAITING' }, data: { state: 'ENDED', endedAt: new Date(), endedWhy: 'withdrawn' } })
    expect(await computerInUseOp(ctx, { runId })).toEqual({ computerId: null })
    expect(await waiting()).toBe(0)
  })

  it('joins the one another conversation asked for, each with a folder and a branch of its own', async () => {
    const one = await runInProject()
    await startComputerOp(one.ctx, { runId: one.runId })
    await prisma.computer.updateMany({ data: { state: 'RUNNING', lastUsedAt: new Date(0) } })
    const two = await runInProject(one.project)
    const joined = await startComputerOp(two.ctx, { runId: two.runId })
    expect(joined).toMatchObject({ joined: true, computer: { state: 'running' } })
    expect(await prisma.computer.count()).toBe(1)
    const [mine, theirs] = [await computerInUseOp(one.ctx, { runId: one.runId }), await computerInUseOp(two.ctx, { runId: two.runId })]
    if (!mine.computerId || !theirs.computerId) throw new Error('both have it')
    expect(mine.computerId).toBe(theirs.computerId)
    expect(mine.work.branch).not.toBe(theirs.work.branch)
    expect(Date.now() - (await prisma.computer.findFirstOrThrow()).lastUsedAt!.getTime()).toBeLessThan(5000)
  })

  it('starts another only when told to, within the limit, and joins the one named', async () => {
    await prisma.org.updateMany({ data: { computersPerProject: 2 } })
    const { ctx, runId } = await runInProject()
    const first = await startComputerOp(ctx, { runId })
    const second = await startComputerOp(ctx, { runId, computer: 'new' })
    if (!first.joined || !second.joined) throw new Error('both were joined')
    expect(second.computer.id).not.toBe(first.computer.id)
    expect(await computerInUseOp(ctx, { runId })).toMatchObject({ computerId: second.computer.id })
    expect(await startComputerOp(ctx, { runId, computer: 'new' })).toMatchObject({ joined: false, computers: [{ id: first.computer.id }, { id: second.computer.id }] })
    await startComputerOp(ctx, { runId, computer: first.computer.id })
    expect(await computerInUseOp(ctx, { runId })).toMatchObject({ computerId: first.computer.id })
    const other = await runInProject()
    await expect(startComputerOp(other.ctx, { runId: other.runId, computer: first.computer.id })).rejects.toMatchObject({ code: 'not_found' })
  })

  it("names a task's work by its key, goes on from the branch the work has, and commits as the agent", async () => {
    const { ctx, project, claims, person } = await runInProject()
    const task = await createTestTask({ data: { projectId: project.id, number: 12, title: 'Fix the totals', onBehalfOfUserId: person.id } })
    await prisma.agentSession.update({ where: { id: claims.sessionId }, data: { taskId: task.id } })
    const runId = 'the-tasks-run'
    const run = { ...ctx, claims: { ...claims, taskId: task.id } } as unknown as CallerContext
    addRun(SITE, { id: runId, sessionId: claims.sessionId, taskId: task.id, status: 'RUNNING' } as never)
    await prisma.workspaceBranch.create({ data: { workspaceId: 'ws-1', ownerType: 'project', ownerId: project.id, name: 'fix-totals', taskId: task.id, userId: person.id } })
    await startComputerOp(run, { runId })
    const name = `${project.key}-${task.number}`.toLowerCase()
    expect(await computerInUseOp(run, { runId })).toMatchObject({ work: { name, branch: `computer/${name}`, from: { 'ws-1': 'fix-totals' }, author: { email: expect.stringContaining('@agents.') } } })
  })

  it('has none once it was released, and says so while it is being', async () => {
    const { ctx, runId } = await runInProject()
    await startComputerOp(ctx, { runId })
    await prisma.computer.updateMany({ data: { state: 'ENDING' } })
    expect(await computerInUseOp(ctx, { runId })).toMatchObject({ state: 'ending' })
    expect(await startComputerOp(ctx, { runId })).toMatchObject({ joined: false, note: expect.stringContaining('being released') })
    await prisma.computer.updateMany({ data: { state: 'ENDED' } })
    expect(await computerInUseOp(ctx, { runId })).toEqual({ computerId: null })
  })

  it("releases its project's, and answers another's as one there is not", async () => {
    const mine = await runInProject()
    const theirs = await runInProject()
    await startComputerOp(theirs.ctx, { runId: theirs.runId })
    const { id } = await prisma.computer.findFirstOrThrow()
    await expect(releaseComputerOp(mine.ctx, { runId: mine.runId, id })).rejects.toMatchObject({ code: 'not_found' })
    expect(await releaseComputerOp(theirs.ctx, { runId: theirs.runId, id })).toMatchObject({ released: true })
    expect(await releaseComputerOp(theirs.ctx, { runId: theirs.runId, id })).toMatchObject({ released: false })
    expect(await prisma.computer.findFirstOrThrow()).toMatchObject({ state: 'ENDED', endedByUserId: theirs.person.id })
    expect((await listComputersOp(theirs.ctx, { runId: theirs.runId })).computers).toEqual([])
  })

  it('is refused for a person who may not work in the project, for a run of another conversation, and outside a project', async () => {
    const { ctx, runId, claims, project, person } = await runInProject()
    const other = await runInProject()
    await expect(startComputerOp(ctx, { runId: other.runId })).rejects.toMatchObject({ code: 'forbidden' })
    await expect(startComputerOp({ kind: 'run', claims: { ...claims, projectId: null } } as unknown as CallerContext, { runId })).rejects.toMatchObject({ code: 'invalid' })
    await prisma.projectMember.update({ where: { projectId_userId: { projectId: project.id, userId: person.id } }, data: { role: 'VIEWER' } })
    await expect(startComputerOp(ctx, { runId })).rejects.toMatchObject({ code: 'forbidden' })
    expect(await prisma.computer.count()).toBe(0)
  })

  it('says why while the organisation has Computers off', async () => {
    const { ctx, runId } = await runInProject()
    await prisma.org.updateMany({ data: { computersOn: false } })
    await expect(startComputerOp(ctx, { runId })).rejects.toMatchObject({ message: expect.stringContaining('Computers are off') })
  })
})
