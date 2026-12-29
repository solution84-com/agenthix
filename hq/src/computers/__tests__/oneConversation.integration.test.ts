/** One conversation's work may go to several sessions: which of them have the Computer one of them was let join, and which never do. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createConversation, createProject, createSession, createTestTask, createUserWithRole, ensureExecutionSite, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import { addRun } from '../../test/fakes/siteRuntimeStore'
import type { CallerContext } from '../../server/controlplane/types'
import { computerInUseOp, startComputerOp } from '../agentTools'
import { computerAnswered } from '../approval'
import { getConversationComputer } from '../operations'
import { computerSettings } from '../settings'
import { shownComputers } from '../shown'

const SITE = 'site-1'
let n = 0
let project: { id: string }
let person: { id: string }
let conversation: { id: string }
let agent: { id: string }

type Of = { person?: { id: string }; conversation?: { id: string } | null; agent?: { id: string }; project?: { id: string }; setting?: 'always' | 'ask' | 'never'; channel?: string; session?: { id: string }; task?: string }

/** A run in a session of its own, or in the one given. */
async function run(of: Of = {}) {
  const [p, c, a, at] = [of.person ?? person, of.conversation === undefined ? conversation : of.conversation, of.agent ?? agent, of.project ?? project]
  const taskId = of.task ?? null
  const session = of.session ?? await createSession({
    userId: p.id, conversationId: c?.id ?? null, agentId: a.id, taskId, workerChannelId: of.channel ?? null, primaryOwnerType: 'project', primaryOwnerId: at.id,
  } as never)
  const claims = {
    siteId: SITE, sessionId: session.id, taskId, projectId: at.id, agentId: a.id, userId: p.id, startedBy: 'person', onBehalfOfUserId: p.id,
    permissions: { bypassed: false, neverTools: of.setting === 'never' ? ['start_computer'] : [], allowedBashPatterns: [], allowedTools: [{ name: 'start_computer', state: of.setting ?? 'ask' }] },
  }
  const ctx = { kind: 'run', claims } as unknown as CallerContext
  const next = (approvedManifest: object | null = null) => {
    const runId = `one-${++n}`
    addRun(SITE, { id: runId, sessionId: session.id, taskId, status: 'RUNNING', approvedManifest } as never)
    return runId
  }
  const asked = next()
  const pending = { tools: [{ name: 'start_computer' }], bashPatterns: [] }
  return {
    session, sessionId: session.id,
    /** The call as the site makes it: at Always at once, else in the run a person's approval started. */
    start: async (args = {}) => {
      if (claims.permissions.allowedTools[0]!.state !== 'ask') return startComputerOp(ctx, { runId: asked, ...args })
      await computerAnswered(session.id, pending, true, p.id)
      return startComputerOp(ctx, { runId: next({ tools: ['start_computer'], bashPatterns: [], approvedAt: '' }), ...args })
    },
    startUnasked: () => startComputerOp(ctx, { runId: asked }),
    deny: () => computerAnswered(session.id, pending, false, p.id),
    /** A run whose manifest has the tool, though no person was asked for it. */
    startCarried: () => startComputerOp(ctx, { runId: next({ tools: ['start_computer'], bashPatterns: [], approvedAt: '' }) }),
    startApprovedBy: async (by: string) => {
      await computerAnswered(session.id, pending, true, by)
      return startComputerOp(ctx, { runId: next({ tools: ['start_computer'], bashPatterns: [], approvedAt: '' }) })
    },
    inUse: () => computerInUseOp(ctx, { runId: asked }),
  }
}
const NONE = { computerId: null }
const newProject = async (...people: { id: string }[]) => {
  const made = await createProject({ name: 'Shop', slug: `one-${++n}`, executionSiteId: (await ensureExecutionSite()).id } as never)
  for (const p of people) await joinProjectAs(made.id, p.id, 'MEMBER')
  return made
}

beforeEach(async () => {
  await prisma.org.create({ data: { name: 'Org', computersOn: true, computersPerProject: 2 } })
  person = await createUserWithRole('MEMBER')
  project = await newProject(person)
  conversation = await createConversation({ openedById: person.id })
  agent = await createAgent({ name: 'Robin' })
})

describe('a Computer in one conversation @SC-2650', () => {
  it("is the same agent's in every session of it for the same person, in the same folder and on the same branch", async () => {
    const first = await run()
    const joined = await first.start()
    if (!joined.joined) throw new Error('it joined')
    const second = await run()
    const has = await second.inUse()
    expect(has).toMatchObject({ computerId: joined.computer.id, work: { branch: joined.branch } })
    expect(await prisma.computerUse.findMany({ select: { sessionId: true } })).toEqual(expect.arrayContaining([{ sessionId: first.sessionId }, { sessionId: second.sessionId }]))
    const [shown] = await shownComputers(await prisma.computer.findMany(), await computerSettings())
    expect(shown!.users).toHaveLength(1)
  })

  it('shows the app one session offered while another has the Computer too', async () => {
    const first = await run()
    const joined = await first.start()
    if (!joined.joined) throw new Error('it joined')
    await prisma.computer.updateMany({ data: { state: 'RUNNING', startedAt: new Date(), lastUsedAt: new Date() } })
    await prisma.computerApp.create({ data: { id: 'app1', computerId: joined.computer.id, port: 3000, folder: 'chat', branch: joined.branch, sessionId: first.sessionId } as never })
    await (await run()).inUse()
    expect((await getConversationComputer({ conversationId: conversation.id }, { user: { id: person.id } } as never))?.apps).toMatchObject([{ id: 'app1' }])
  })

  it("is not another person's, another agent's, another conversation's or another project's", async () => {
    await (await run()).start()
    await prisma.computer.updateMany({ data: { state: 'RUNNING' } })
    const other = await createUserWithRole('MEMBER')
    await joinProjectAs(project.id, other.id, 'MEMBER')
    const nobodys = [
      await run({ person: other }),
      await run({ agent: await createAgent({ name: 'Kernel' }) }),
      await run({ conversation: await createConversation({ openedById: person.id }) }),
      await run({ project: await newProject(person) }),
    ]
    for (const r of nobodys) expect(await r.inUse()).toEqual({ computerId: null })
    expect(await prisma.computerUse.count()).toBe(1)
  })

  it('stays the one a session joined itself, and is none once it is being released', async () => {
    const [first, second] = [await run(), await run()]
    const one = await first.start()
    const two = await second.start({ computer: 'new' })
    if (!one.joined || !two.joined) throw new Error('both joined')
    expect(await first.inUse()).toMatchObject({ computerId: one.computer.id })
    expect(await second.inUse()).toMatchObject({ computerId: two.computer.id })
    await prisma.computer.updateMany({ data: { state: 'ENDING' } })
    expect(await (await run()).inUse()).toEqual({ computerId: null })
  })
})

describe('a Computer nobody approved for this work @SC-2650', () => {
  it('is not used after a Deny, though the same person approved it elsewhere in the conversation', async () => {
    const [approved, denied] = [await run(), await run()]
    await approved.start()
    await denied.deny()
    expect(await denied.inUse()).toEqual(NONE)
    expect(await (await run()).inUse()).toEqual(NONE)
    expect(await approved.inUse()).toMatchObject({ computerId: expect.any(String) })
    await (await run()).start()
    expect(await denied.inUse()).toMatchObject({ computerId: expect.any(String) })
  })

  it('is not used after a Deny given between the approval and the start', async () => {
    const [approved, denied] = [await run(), await run()]
    const real = Date.now()
    vi.useFakeTimers({ now: real + 1000, toFake: ['Date'] })
    await denied.deny()
    vi.setSystemTime(real)
    await approved.start()
    vi.useRealTimers()
    expect(await denied.inUse()).toEqual(NONE)
  })

  it('was joined while the setting was Always, and is asked for once it is Ask', async () => {
    const first = await run({ setting: 'always' })
    await first.start()
    expect(await first.inUse()).toMatchObject({ computerId: expect.any(String) })
    expect(await (await run()).inUse()).toEqual(NONE)
    expect(await (await run({ session: first.session })).inUse()).toEqual(NONE)
  })

  it('is not carried from a private channel to the main conversation, or back', async () => {
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: `project:${project.id}` } })
    await (await run({ channel: channel.id })).start()
    expect(await (await run()).inUse()).toEqual(NONE)
    expect(await (await run({ channel: channel.id })).inUse()).toMatchObject({ computerId: expect.any(String) })
  })

  it("in a task's session is each person's and each agent's own to ask for", async () => {
    const task = await createTestTask({ data: { projectId: project.id, number: 1, title: 'Fix', onBehalfOfUserId: person.id } })
    const mine = await run({ task: task.id, conversation: null })
    await mine.start()
    const other = await createUserWithRole('MEMBER')
    await joinProjectAs(project.id, other.id, 'MEMBER')
    const same = { task: task.id, conversation: null, session: mine.session }
    expect(await (await run({ ...same, person: other })).inUse()).toEqual(NONE)
    expect(await (await run({ ...same, agent: await createAgent({ name: 'Kernel' }) })).inUse()).toEqual(NONE)
    expect(await (await run(same)).inUse()).toMatchObject({ computerId: expect.any(String) })
  })

  it("is not let in by an older approval, after a Deny or someone else's word", async () => {
    const asks = await run()
    await asks.start()
    await prisma.computer.updateMany({ data: { state: 'ENDED', endedAt: new Date() } })
    await expect(asks.startApprovedBy((await createUserWithRole('MEMBER')).id)).rejects.toMatchObject({ code: 'forbidden' })
    await asks.start()
    await prisma.computer.updateMany({ data: { state: 'ENDED', endedAt: new Date() } })
    await asks.deny()
    await expect(asks.startCarried()).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('is refused by hq itself, whatever the site let through, and at Never', async () => {
    const first = await run()
    await expect(first.startUnasked()).rejects.toMatchObject({ code: 'forbidden' })
    await expect(first.startApprovedBy((await createUserWithRole('MEMBER')).id)).rejects.toMatchObject({ code: 'forbidden' })
    expect(await prisma.computer.count()).toBe(0)
    await first.start()
    expect(await (await run({ setting: 'never', session: first.session })).inUse()).toEqual(NONE)
  })
})
