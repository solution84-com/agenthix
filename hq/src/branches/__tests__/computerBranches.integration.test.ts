/** Branches a Computer pushed, against the real test database: listed, whose they are, merged, deleted, and never taken for the work's own. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteMethodName } from '@agenthix/core'
import { prisma } from '../../test/db'
import { createConversation, createProject, createSession, createUserWithRole, ensureExecutionSite, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../conversations/coordinator/events', () => ({ conversationEvents: { message: vi.fn(), operation: vi.fn(), operationLines: vi.fn() } }))
const workspaceRow = vi.hoisted(() => ({ current: null as null | Record<string, unknown> }))
vi.mock('../../storage/workspaceStore', async () => {
  const actual = await vi.importActual<object>('../../storage/workspaceStore')
  return { ...actual, getWorkspace: vi.fn(async (id: string) => (workspaceRow.current?.id === id ? workspaceRow.current : null)) }
})
const site = vi.hoisted(() => ({ calls: [] as string[], answer: {} as Record<string, (p: Record<string, unknown>) => unknown> }))
vi.mock('../siteCalls', () => ({
  siteCall: vi.fn(async (_siteId: string, method: SiteMethodName, params: Record<string, unknown>) => {
    site.calls.push(method)
    const answer = site.answer[method]
    if (!answer) throw new Error(`no answer for ${method}`)
    return answer(params)
  }),
}))

import * as runtime from '../../test/fakes/siteRuntimeStore'
import { answerComputer, sha256 } from '../../computers/computerApi'
import { workOf } from '../../computers/uses'
import { branchOfSession, openBranchOfWork } from '../branchRows'
import { getWorkspaceRemoval } from '../workspaceRemoval'
import { placesForLead } from '../../conversations/lead/placesBlock'
import { deleteBranchAction, getWorkspaceBranchesQuery, mergeBranchAction, renameBranchAction } from '../operations'

const [MAIN, TIP, V2] = ['a', 'b', 'c'].map(c => c.repeat(40)) as [string, string, string]
let n = 0
let siteRow: { id: string; siteId: string }
let member: { id: string }
let projectId: string
let workspaceId: string
let conversationId: string
let session: { id: string; agentId: string }
let computerId: string
let theirs: string

const ctx = () => ({ user: { id: member.id } })
let inRepo: { name: string; pushed?: true }[]
const lines = async () => {
  const view = await getWorkspaceBranchesQuery({ workspaceId }, ctx() as never)
  if (!view.git) throw new Error('it has Git')
  return view.branches
}
const released = () => prisma.computer.updateMany({ data: { state: 'ENDED', endedAt: new Date() } })

beforeEach(async () => {
  runtime.reset()
  site.calls.length = 0
  siteRow = await ensureExecutionSite()
  member = await createUserWithRole('MEMBER')
  const project = await createProject({ name: 'Shop', slug: `cb-${++n}` })
  projectId = project.id
  await joinProjectAs(projectId, member.id, 'MEMBER')
  workspaceId = `cb-ws-${n}`
  await prisma.workspacePlacement.create({ data: { workspaceId, siteId: siteRow.id } })
  workspaceRow.current = { id: workspaceId, name: 'shop', ownerType: 'project', ownerId: projectId, siteId: siteRow.siteId, allowedTools: null }
  conversationId = (await createConversation({ openedById: member.id })).id
  session = await createSession({ userId: member.id, conversationId, primaryOwnerType: 'project', primaryOwnerId: projectId, primaryWorkspaceId: workspaceId } as never)
  computerId = (await prisma.computer.create({ data: { projectId, executionSiteId: siteRow.id, state: 'RUNNING', askedForUserId: member.id, secretHash: sha256('s') } })).id
  const now = new Date()
  await prisma.computerUse.create({ data: { computerId, sessionId: session.id, agentId: session.agentId, forUserId: member.id, joinedAt: now, lastUsedAt: now } })
  theirs = (await workOf(session.id, projectId, session.agentId)).branch
  inRepo = [{ name: theirs, pushed: true }]
  const commit = { id: TIP, subject: 's', author: { name: 'K', email: 'k@a.b' }, onBehalfOf: null, at: new Date().toISOString() }
  site.answer = {
    'branch.list': () => ({ main: { name: 'main', head: MAIN, versions: 1 }, branches: inRepo.map(b => ({ ...b, head: TIP, ahead: 1, behind: 0, lastCommit: commit })), overflow: false }),
    'git.merge': () => ({ merged: true, mergedCommit: TIP, version: { number: 2, commit: V2 } }),
    'branch.delete': (p) => { inRepo = inRepo.filter(b => b.name !== p.branch); return { deleted: true, lostCommits: 1 } },
  }
})

describe('a branch a Computer pushed @SC-2643', () => {
  it("is listed as its conversation's, marked, once, and leaves out one an agent made with its own git", async () => {
    inRepo.push({ name: 'backup' })
    const first = await lines()
    expect(first).toMatchObject([{ name: theirs, fromComputer: true, whose: { kind: 'conversation', conversationId } }])
    await Promise.all([lines(), lines()])
    expect(await prisma.workspaceBranch.count()).toBe(1)
  })

  it("is listed as a Computer's when its name says no work", async () => {
    inRepo = [{ name: 'saved-1234abcd-main', pushed: true }]
    expect(await lines()).toMatchObject([{ name: 'saved-1234abcd-main', fromComputer: true, whose: { kind: 'computer' } }])
  })

  it("is never taken for the work's own branch", async () => {
    await lines()
    expect(await openBranchOfWork(prisma, workspaceId, { conversationId })).toBeNull()
    expect(await branchOfSession(session.id)).toBeNull()
    expect((await workOf(session.id, projectId, session.agentId)).from).toEqual({})
    await prisma.workspaceBranch.create({ data: { workspaceId, ownerType: 'project', ownerId: projectId, name: 'corner-shop', conversationId, userId: member.id } })
    expect((await branchOfSession(session.id))?.name).toBe('corner-shop')
    expect(await lines()).toHaveLength(2)
  })

  it('takes more pushes once it is listed', async () => {
    await lines()
    await prisma.workspaceBranch.create({ data: { workspaceId, ownerType: 'project', ownerId: projectId, name: 'corner-shop', conversationId, userId: member.id } })
    expect(await answerComputer(siteRow.id, { ask: 'push', computerId, secretHash: sha256('s'), workspaceId } as never)).toMatchObject({ ok: true, answer: { kept: ['corner-shop'] } })
  })

  it('stays open when merged while its Computer is there, and closes with the merge after that', async () => {
    const [b] = await lines()
    const merge = () => mergeBranchAction({ branchId: b!.id, message: 'Opening hours', expectedMain: MAIN }, ctx() as never)
    expect(await merge()).toMatchObject({ outcome: 'merged', branchClosed: false })
    expect(await lines()).toHaveLength(1)
    await released()
    expect(await merge()).toMatchObject({ outcome: 'merged', branchClosed: true })
    expect(await lines()).toHaveLength(0)
  })

  it('does not come back while a merged branch is still in the repository', async () => {
    await released()
    const [b] = await lines()
    site.answer['branch.delete'] = () => { throw new Error('away') }
    await mergeBranchAction({ branchId: b!.id, message: 'Opening hours', expectedMain: MAIN }, ctx() as never)
    expect(await lines()).toHaveLength(0)
  })

  it('is renamed and deleted only once its Computer is released', async () => {
    const [b] = await lines()
    await expect(renameBranchAction({ branchId: b!.id, name: 'hours' }, ctx() as never)).rejects.toMatchObject({ statusCode: 409 })
    await expect(deleteBranchAction({ branchId: b!.id }, ctx() as never)).rejects.toMatchObject({ statusCode: 409 })
    await released()
    expect(await deleteBranchAction({ branchId: b!.id }, ctx() as never)).toEqual({ lostCommits: 1 })
    expect(await lines()).toHaveLength(0)
  })

  it('closes when merging finds nothing new, once its Computer is released', async () => {
    const [b] = await lines()
    const merge = () => mergeBranchAction({ branchId: b!.id, message: 'Opening hours', expectedMain: MAIN }, ctx() as never)
    await merge()
    site.answer['git.merge'] = () => ({ merged: false, reason: 'nothing_to_merge' })
    expect(await merge()).toEqual({ outcome: 'nothing_to_merge' })
    await released()
    expect(await merge()).toEqual({ outcome: 'nothing_to_merge', branchClosed: true })
    expect(await lines()).toHaveLength(0)
  })

  it("is the work's only by the whole name a Computer gives it", async () => {
    inRepo = [{ name: theirs.replace('computer/', ''), pushed: true }]
    expect(await lines()).toMatchObject([{ whose: { kind: 'computer' } }])
  })

  it('is named before its workspace is deleted, though nobody has looked at it yet', async () => {
    expect((await getWorkspaceRemoval({ workspaceId }, ctx() as never)).branches).toMatchObject([{ name: theirs }])
  })

  it("is not told to the lead as the conversation's own", async () => {
    await lines()
    expect((await placesForLead(conversationId, member.id))?.branches).toBeUndefined()
  })
})
