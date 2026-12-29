/**
 * *Bring up to date* and *Can't open a workspace* against the real test database (ADR-0094): pressing the button asks
 * the branch's own agent as the person, with what merging needs; a merge that clashes asks no one; and a workspace that
 * cannot be opened answers the same whether it is not there or not the person's to read. The site's answers are
 * replaced: they leave hq.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteMethodName } from '@agenthix/core'
import { prisma } from '../../test/db'
import { createAgent, createConversation, createProject, createTestTask, createUserWithRole, ensureExecutionSite, joinProjectAs } from '../../test/factories'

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
vi.mock('../../conversations/coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))
vi.mock('../../conversations/coordinator/events', () => ({ conversationEvents: { message: vi.fn(), operation: vi.fn(), operationLines: vi.fn() } }))
const workspaceRow = vi.hoisted(() => ({ current: null as null | Record<string, unknown> }))
vi.mock('../../storage/workspaceStore', async () => {
  const actual = await vi.importActual<object>('../../storage/workspaceStore')
  return { ...actual, getWorkspace: vi.fn(async (id: string) => (workspaceRow.current?.id === id ? workspaceRow.current : null)) }
})
const site = vi.hoisted(() => ({ answer: {} as Record<string, (p: Record<string, unknown>) => unknown> }))
vi.mock('../siteCalls', () => ({
  siteCall: vi.fn(async (_siteId: string, method: SiteMethodName, params: Record<string, unknown>) => {
    const answer = site.answer[method]
    if (!answer) throw new Error(`no answer for ${method}`)
    return answer(params)
  }),
}))

import * as runtime from '../../test/fakes/siteRuntimeStore'
import { openJson, sealText } from '../../conversations/sealing'
import { readMessages } from '../../conversations/store/messages'
import { sayMerged } from '../clashAsk'
import { askToMerge } from '../mergeCard'
import { parseMergeCardArgs } from '../mergeCardArgs'
import { prepareCodeWork } from '../codeWorkDispatch'
import { bringBranchUpToDateAction, getWorkspaceBranchesQuery, getWorkspaceRefusalQuery, mergeBranchAction } from '../operations'
import { __resetStartingForTests } from '../working'

const MAIN = 'a'.repeat(40)

let logicalSiteId: string
let member: { id: string }
let viewer: { id: string }
let outsider: { id: string }
let projectId: string
let workspaceId: string
let n = 0

const ctx = (u: { id: string }) => ({ user: u })

beforeEach(async () => {
  site.answer = {
    'branch.list': () => ({ main: { name: 'main', head: MAIN, versions: 1 }, branches: [], overflow: false }),
    'branch.create': (p) => ({ branch: p.branch, copyId: p.copyId, head: MAIN, base: MAIN }),
  }
  __resetStartingForTests()
  runtime.reset()
  const s = await ensureExecutionSite()
  logicalSiteId = s.siteId
  member = await createUserWithRole('MEMBER')
  viewer = await createUserWithRole('MEMBER')
  outsider = await createUserWithRole('MEMBER')
  const project = await createProject({ name: 'Website relaunch', slug: `web-${++n}` })
  projectId = project.id
  await joinProjectAs(projectId, member.id, 'MEMBER')
  await joinProjectAs(projectId, viewer.id, 'VIEWER')
  workspaceId = `ws-up-${n}`
  await prisma.workspacePlacement.create({ data: { workspaceId, siteId: s.id } })
  workspaceRow.current = { id: workspaceId, name: 'website-code', ownerType: 'project', ownerId: projectId, siteId: logicalSiteId, allowedTools: null }
})

async function taskBranch() {
  const agent = await createAgent({ name: 'Kernel' })
  const task = await createTestTask({ data: { title: 'Login page', projectId, number: ++n, onBehalfOfUserId: member.id, workspaceId, assignedAgentId: agent.id } })
  const made = await prepareCodeWork({
    work: { taskId: task.id }, workspaceId, owner: { type: 'project', id: projectId }, personId: member.id, agentId: agent.id, nameFrom: 'Login page', runSiteId: logicalSiteId,
  })
  made!.release()
  const branch = await prisma.workspaceBranch.findFirstOrThrow({ where: { taskId: task.id } })
  return { task, branch }
}

describe('Bring up to date', () => {
  it("asks the branch's task, as the person who pressed it, and runs it again", async () => {
    const { task, branch } = await taskBranch()
    expect(await bringBranchUpToDateAction({ branchId: branch.id }, ctx(member))).toEqual({ asked: true })
    const comment = await prisma.taskComment.findFirstOrThrow({ where: { taskId: task.id } })
    expect(comment).toMatchObject({ authorType: 'USER', userId: member.id })
    expect(comment.content).toContain(`Please bring ${branch.name} up to date with main`)
    expect(comment.content).toContain('update_from_main')
    expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).runState).toBe('RUN_QUEUED')
  })

  it('refuses a Viewer with 403, as merging does, and asks no one', async () => {
    const { task, branch } = await taskBranch()
    await expect(bringBranchUpToDateAction({ branchId: branch.id }, ctx(viewer))).rejects.toMatchObject({ statusCode: 403 })
    await expect(mergeBranchAction({ branchId: branch.id, message: 'Login', expectedMain: MAIN }, ctx(viewer))).rejects.toMatchObject({ statusCode: 403 })
    expect(await prisma.taskComment.count({ where: { taskId: task.id } })).toBe(0)
  })

  it('refuses a branch that is not open any more with 404', async () => {
    const { branch } = await taskBranch()
    await prisma.workspaceBranch.update({ where: { id: branch.id }, data: { state: 'MERGED', mergedAt: new Date() } })
    await expect(bringBranchUpToDateAction({ branchId: branch.id }, ctx(member))).rejects.toMatchObject({ statusCode: 404 })
  })

  it("asks, and says it was merged, in the part of a shared conversation the branch's project is read in", async () => {
    const home = await createProject({ name: 'Home', slug: `home-${++n}` })
    await joinProjectAs(home.id, member.id, 'MEMBER')
    await joinProjectAs(home.id, outsider.id, 'MEMBER')
    await prisma.project.update({ where: { id: projectId }, data: { accessLevel: 'PRIVATE' } })
    const partsSaid = async (other: { id: string } | null) => {
      const c = await createConversation({ openedById: member.id, home: 'PROJECT', projectId: home.id })
      if (other) await prisma.conversationMember.create({ data: { conversationId: c.id, personId: other.id } })
      const b = await prisma.workspaceBranch.create({ data: { workspaceId, ownerType: 'project', ownerId: projectId, name: `work-${++n}`, conversationId: c.id, userId: member.id } })
      expect(await bringBranchUpToDateAction({ branchId: b.id }, ctx(member))).toEqual({ asked: true })
      await sayMerged({ conversationId: c.id }, b, member.id, b.name, 'main', 4)
      const rows = await prisma.conversationMessage.findMany({ where: { conversationId: c.id, kind: { in: ['TEXT', 'NOTICE'] } }, select: { channelId: true, sourcePlaces: true }, orderBy: { createdAt: 'asc' } })
      // Each carries the branch's project, for whoever joins or loses access later.
      expect(rows.map(r => r.sourcePlaces)).toEqual([[`project:${projectId}`], [`project:${projectId}`]])
      const channel = await prisma.conversationChannel.findFirst({ where: { conversationId: c.id, place: `project:${projectId}` } })
      return { said: rows.map(r => r.channelId), channelId: channel?.id ?? null }
    }
    const shared = await partsSaid(outsider)
    expect(shared.channelId).not.toBeNull()
    expect(shared.said).toEqual([shared.channelId, shared.channelId])
    // Everyone in it can access the project: the main conversation, as before.
    const colleague = await createUserWithRole('MEMBER')
    await joinProjectAs(home.id, colleague.id, 'MEMBER')
    await joinProjectAs(projectId, colleague.id, 'MEMBER')
    expect(await partsSaid(colleague)).toEqual({ said: [null, null], channelId: null })
  })

  it("an agent's ask to merge is in the part its work is in while its person can answer it, else where others can, without the agent's summary", async () => {
    await joinProjectAs(projectId, outsider.id, 'MEMBER')
    const agent = await createAgent({ name: 'Kernel' })
    const asked = async (person: { id: string }) => {
      const c = await createConversation({ openedById: person.id, home: 'PROJECT', projectId, agentId: agent.id })
      await prisma.conversationMember.create({ data: { conversationId: c.id, personId: outsider.id } })
      const own = await prisma.conversationChannel.create({ data: { conversationId: c.id, place: `person:${person.id}` } })
      const runId = `run-merge-${++n}`
      await prisma.operation.create({ data: {
        conversationId: c.id, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: runId, state: 'RUNNING', title: sealText('t'),
        authorisedById: person.id, runId, channelId: own.id, sourcePlaces: [`person:${person.id}`],
      } })
      const branch = await prisma.workspaceBranch.create({
        data: { workspaceId, ownerType: 'project', ownerId: projectId, name: `ask-${n}`, conversationId: c.id, userId: person.id }, include: { copies: true },
      })
      const ask = () => askToMerge({ branch, logicalSiteId, agentId: agent.id, runId, personId: person.id, message: 'The form is ready' })
      expect(await ask()).toMatchObject({ asked: true, alreadyAsked: false })
      expect(await ask()).toMatchObject({ asked: true, alreadyAsked: true })
      const cards = (await readMessages(c.id, { limit: 20 })).filter(m => m.kind === 'APPROVAL_REQUEST')
      expect(cards).toHaveLength(1)
      const { args } = await prisma.operation.findUniqueOrThrow({ where: { id: cards[0]!.operationId! }, select: { args: true } })
      const version = parseMergeCardArgs(openJson(args as never))!.message
      return { inOwn: cards[0]!.channelId === own.id, inMain: !cards[0]!.channelId, version: version.replace(/\d+$/, 'n'), tellsSummary: JSON.stringify(cards[0]!.body).includes('The form is ready') }
    }
    expect(await asked(member)).toEqual({ inOwn: true, inMain: false, version: 'The form is ready', tellsSummary: true })
    // Their role changed since the work began: a Viewer can't merge, and doesn't read the project's work, so it is asked in the project's channel.
    expect(await asked(viewer)).toEqual({ inOwn: false, inMain: false, version: 'Merge ask-n', tellsSummary: false })
  })

  it("an agent's ask to merge in a task's thread, which has no parts, keeps the summary, and tells the agent who is asked", async () => {
    const { task, branch } = await taskBranch()
    const full = await prisma.workspaceBranch.findUniqueOrThrow({ where: { id: branch.id }, include: { copies: true } })
    const ask = (person: { id: string }) => askToMerge({ branch: full, logicalSiteId, agentId: task.assignedAgentId!, runId: 'run-task', personId: person.id, message: 'The form is ready' })
    expect((await ask(viewer)).note).toContain("can't merge here, so the confirmation went to someone who can")
    expect((await ask(member)).note).toContain('The person already has a confirmation waiting')
    const thread = await prisma.conversation.findUniqueOrThrow({ where: { taskId: task.id } })
    const [card] = (await readMessages(thread.id, { limit: 20 })).filter(m => m.kind === 'APPROVAL_REQUEST')
    expect(card!.channelId ?? null).toBeNull()
    expect(card!.body).toMatchObject({ reason: 'Summary: The form is ready' })
  })

  it('someone who may not speak in the conversation is refused, and no part is opened for it', async () => {
    await prisma.project.update({ where: { id: projectId }, data: { accessLevel: 'PRIVATE' } })
    const other = await createUserWithRole('MEMBER')
    await joinProjectAs(projectId, other.id, 'MEMBER')
    const home = await createProject({ name: 'Home', slug: `home-${++n}` })
    await joinProjectAs(home.id, member.id, 'MEMBER')
    await joinProjectAs(home.id, outsider.id, 'MEMBER')
    const c = await createConversation({ openedById: member.id, home: 'PROJECT', projectId: home.id })
    await prisma.conversationMember.create({ data: { conversationId: c.id, personId: outsider.id } })
    const b = await prisma.workspaceBranch.create({ data: { workspaceId, ownerType: 'project', ownerId: projectId, name: `work-${++n}`, conversationId: c.id, userId: member.id } })
    await expect(bringBranchUpToDateAction({ branchId: b.id }, ctx(other))).rejects.toMatchObject({ statusCode: expect.any(Number) })
    expect(await prisma.conversationChannel.count({ where: { conversationId: c.id } })).toBe(0)
    expect(await prisma.conversationMessage.count({ where: { conversationId: c.id } })).toBe(0)
  })

  it('a merge that clashes merges nothing and asks no one: the button does', async () => {
    const { task, branch } = await taskBranch()
    site.answer['git.merge'] = () => ({ merged: false, reason: 'clash', clashes: [{ path: 'src/App.tsx', version: null }] })
    const result = await mergeBranchAction({ branchId: branch.id, message: 'Login', expectedMain: MAIN }, ctx(member))
    expect(result).toMatchObject({ outcome: 'clash', agentAsked: false })
    expect(await prisma.taskComment.count({ where: { taskId: task.id } })).toBe(0)
    expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).runState).not.toBe('RUN_QUEUED')
  })
})

describe("why a workspace can't be opened", () => {
  it('says it is gone when no workspace has that id', async () => {
    expect(await getWorkspaceRefusalQuery({ workspaceId: 'no-such-workspace' }, ctx(member))).toEqual({ reason: 'gone' })
  })

  it('is the same answer to a person who may not read it, in a project they can see or not, as for one that is not there @SC-2387', async () => {
    const missing = await getWorkspaceRefusalQuery({ workspaceId: 'no-such-workspace' }, ctx(outsider))
    expect(await getWorkspaceRefusalQuery({ workspaceId }, ctx(outsider))).toEqual(missing)
    await prisma.project.update({ where: { id: projectId }, data: { accessLevel: 'PRIVATE' } })
    expect(await getWorkspaceRefusalQuery({ workspaceId }, ctx(outsider))).toEqual(missing)
    expect(await getWorkspaceRefusalQuery({ workspaceId }, ctx(viewer))).toEqual(missing)
    const answered = (id: string) => getWorkspaceBranchesQuery({ workspaceId: id }, ctx(outsider)).then(() => null, (e: { statusCode: number; message: string }) => [e.statusCode, e.message])
    expect(await answered(workspaceId)).toEqual([404, 'Workspace not found'])
    expect(await answered('no-such-workspace')).toEqual([404, 'Workspace not found'])
  })

  it('says it can be opened to a person who may read it', async () => {
    expect(await getWorkspaceRefusalQuery({ workspaceId }, ctx(member))).toEqual({ reason: 'open' })
  })
})
