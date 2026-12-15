/**
 * Steer, against the real test database (collaboration, someone else's run): a member who did not start a task's run
 * sends a message into it while it goes, from the task page's Steer or the task's conversation. The run stays its
 * starter's; the message joins the task's conversation under its sender, taken so no lead turn answers it too, and
 * the line recording the steer is written by id once the site says the run has it. Refused: a Viewer, someone outside
 * the project, no run going, an OpenCode run, a run the site says has ended, a site older than 1.4. The site is the
 * shared fake.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createProject, createSession, createTestTask, createUserWithRole, joinProjectAs, createAgent } from '../../test/factories'
import { ctx } from './projectsHarness'

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../conversations/coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))

import { steerTaskRun, getTaskSteer } from '../steerTaskOperations'
import { STEER_HARNESS, STEER_NO_RUN, steerIdOf } from '../taskSteer'
import { admitMessage } from '../../conversations/coordinator/admission'
import { openJson } from '../../conversations/sealing'
import { ChannelRequestFailed } from '../../sites/channel'
import * as siteStore from '../../test/fakes/siteRuntimeStore'
import * as dispatchFake from '../../test/fakes/dispatchService'

const SITE = 'site-1'

/** Mia started the run; Sam is another member of the project. */
async function cast(opts: { runState?: string; thread?: boolean; runtime?: string } = {}) {
  const mia = await createUserWithRole('MEMBER')
  const sam = await createUserWithRole('MEMBER')
  const agent = await createAgent()
  const project = await createProject({ accessLevel: 'OPEN' })
  await joinProjectAs(project.id, mia.id)
  await joinProjectAs(project.id, sam.id)
  const task = await createTestTask({
    data: {
      projectId: project.id, title: 'QR-12', number: 12, assignedAgentId: agent.id, runState: opts.runState ?? 'RUN_ACTIVE',
      runId: 'run-1', runStartedBy: 'person', queuedByUserId: mia.id, onBehalfOfUserId: mia.id,
    },
  })
  if (opts.runtime) await createSession({ userId: mia.id, agentId: agent.id, taskId: task.id, runtime: opts.runtime, sessionType: 'task' })
  vi.mocked(dispatchFake.resolveSiteIdForTask).mockResolvedValue(SITE)
  siteStore.addRun(SITE, { id: 'run-1', taskId: task.id, status: 'RUNNING' })
  const thread = opts.thread === false ? null : await createConversation({ openedById: mia.id, home: 'TASK', taskId: task.id, projectId: project.id, agentId: null })
  return { mia, sam, agent, project, task, thread }
}

const messagesOf = (conversationId: string) => prisma.conversationMessage.findMany({ where: { conversationId }, orderBy: { seq: 'asc' } })

describe('Steer from the task page @SC-2289', () => {
  it("delivers a member's message into a run someone else started, under its sender, recorded once by id", async () => {
    const { sam, mia, task, thread } = await cast()
    const before = await prisma.task.findUniqueOrThrow({ where: { id: task.id } })

    const result = await steerTaskRun({ taskId: task.id, text: '  Skip the payment tests ', clientMessageId: 'c-1' }, ctx(sam))

    expect(siteStore.steers).toEqual([{ siteId: SITE, runId: 'run-1', steerId: steerIdOf('run-1', sam.id, 'c-1'), text: 'Skip the payment tests', byUserId: sam.id }])
    // The site takes only a UUID as a steer's id (its dispatchParams: z.string().uuid()).
    expect(siteStore.steers[0]!.steerId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(steerIdOf('run-1', sam.id, 'c-2')).not.toBe(siteStore.steers[0]!.steerId)
    const rows = await messagesOf(thread!.id)
    const message = rows.find(m => m.kind === 'TEXT')!
    expect(result).toEqual({ delivered: true, messageId: message.id })
    expect(message).toMatchObject({ role: 'PERSON', authorId: sam.id, queueState: 'TAKEN', turnId: null })
    const notice = rows.find(m => m.kind === 'NOTICE')!
    const body = openJson<{ text: string; runAct: Record<string, unknown> }>(notice.body)
    expect(body.runAct).toMatchObject({ act: 'steered', byUserId: sam.id, runId: 'run-1', messageId: message.id })
    expect(body.text).toBe('A message joined the run.')
    expect(body.text).not.toContain(sam.id)

    // The run is still Mia's, and nothing about the task moved.
    const after = await prisma.task.findUniqueOrThrow({ where: { id: task.id } })
    expect(after).toMatchObject({ runState: 'RUN_ACTIVE', queuedByUserId: mia.id, onBehalfOfUserId: mia.id, runId: before.runId })

    // Sent again: the same message, nothing more sent or written.
    await expect(steerTaskRun({ taskId: task.id, text: 'Skip the payment tests', clientMessageId: 'c-1' }, ctx(sam))).resolves.toEqual({ delivered: true, messageId: null })
    expect(siteStore.steers).toHaveLength(1)
    expect(await messagesOf(thread!.id)).toHaveLength(2)

    // A second steer is a second record.
    await steerTaskRun({ taskId: task.id, text: 'Also skip lint', clientMessageId: 'c-2' }, ctx(sam))
    expect((await messagesOf(thread!.id)).filter(m => m.kind === 'NOTICE')).toHaveLength(2)

    // Each steer is a line of the Activity tab of its own, by ids alone, the run in its detail.
    const steered = await prisma.taskActivity.findMany({ where: { taskId: task.id, kind: 'RUN_STEERED' }, orderBy: { createdAt: 'asc' } })
    expect(steered).toHaveLength(2)
    expect(steered[0]).toMatchObject({ userId: sam.id, runId: null, detail: { runId: 'run-1', messageId: message.id, agentId: task.assignedAgentId } })
    expect(JSON.stringify(steered)).not.toContain('Skip')
    // Now says Sam's own last one, in Sam's words; Mia, who sent none, is told nothing.
    await expect(getTaskSteer({ taskId: task.id }, ctx(sam))).resolves.toMatchObject({ offered: true, yours: { text: 'Also skip lint' } })
    await expect(getTaskSteer({ taskId: task.id }, ctx(mia))).resolves.toEqual({ offered: true, yours: null })
  })

  it('opens the task’s conversation for a steer when it has none', async () => {
    const { sam, task } = await cast({ thread: false })
    await steerTaskRun({ taskId: task.id, text: 'Skip the payment tests', clientMessageId: 'c-1' }, ctx(sam))
    const thread = await prisma.conversation.findUniqueOrThrow({ where: { taskId: task.id } })
    expect(thread.home).toBe('TASK')
    expect((await messagesOf(thread.id)).map(m => m.kind)).toEqual(['TEXT', 'NOTICE'])
  })

  it("refuses the project's Viewer, someone outside a private project, and someone signed out, sending and writing nothing", async () => {
    const { project, task, thread } = await cast()
    const viewer = await createUserWithRole('MEMBER')
    await joinProjectAs(project.id, viewer.id, 'VIEWER')
    const args = { taskId: task.id, text: 'x', clientMessageId: 'c-1' }
    await expect(steerTaskRun(args, ctx(viewer))).rejects.toMatchObject({ statusCode: 403 })
    await prisma.project.update({ where: { id: project.id }, data: { accessLevel: 'PRIVATE' } })
    await expect(steerTaskRun(args, ctx(await createUserWithRole('MEMBER')))).rejects.toMatchObject({ statusCode: expect.any(Number) })
    await expect(steerTaskRun(args, ctx(null))).rejects.toMatchObject({ statusCode: 401 })
    expect(siteStore.steers).toEqual([])
    expect(await messagesOf(thread!.id)).toEqual([])
  })

  it('refuses when no run is going, or the site says it ended, writing nothing', async () => {
    const idle = await cast({ runState: 'RUN_NONE' })
    await expect(steerTaskRun({ taskId: idle.task.id, text: 'x', clientMessageId: 'c-1' }, ctx(idle.sam))).rejects.toMatchObject({ statusCode: 409, message: STEER_NO_RUN })
    expect(siteStore.steers).toEqual([])

    const ended = await cast()
    siteStore.steerRun.mockResolvedValueOnce({ delivered: false, reason: 'ended' })
    await expect(steerTaskRun({ taskId: ended.task.id, text: 'x', clientMessageId: 'c-1' }, ctx(ended.sam))).rejects.toMatchObject({ statusCode: 409, message: STEER_NO_RUN })
    expect(await messagesOf(ended.thread!.id)).toEqual([])
  })

  it("refuses an OpenCode run with words saying why, sending nothing", async () => {
    const { sam, task } = await cast({ runtime: 'opencode' })
    await expect(steerTaskRun({ taskId: task.id, text: 'x', clientMessageId: 'c-1' }, ctx(sam))).rejects.toMatchObject({ statusCode: 409, message: STEER_HARNESS })
    expect(siteStore.steers).toEqual([])
  })

  it('says a site older than 1.4 must be upgraded, and a site that did not answer is a 503', async () => {
    const { sam, task, thread } = await cast()
    siteStore.steerRun.mockRejectedValueOnce(new ChannelRequestFailed('This Execution Site speaks site protocol 1.3, and this needs 1.4 or later. Upgrade the site, then try again. Nothing was changed.', 'unknown_method'))
    await expect(steerTaskRun({ taskId: task.id, text: 'x', clientMessageId: 'c-1' }, ctx(sam))).rejects.toMatchObject({ statusCode: 409, message: expect.stringMatching(/Upgrade the site/) })
    siteStore.makeSiteUnreachable(SITE)
    await expect(steerTaskRun({ taskId: task.id, text: 'x', clientMessageId: 'c-2' }, ctx(sam))).rejects.toMatchObject({ statusCode: 503 })
    expect(await messagesOf(thread!.id)).toEqual([])
  })
})

describe('A message in the task’s conversation while its run goes', () => {
  it('joins the run, taken so no lead turn answers it, and is recorded', async () => {
    const { sam, thread } = await cast()
    const result = await admitMessage({ conversationId: thread!.id, text: 'Skip the payment tests', clientMessageId: 'm-1' }, sam.id)
    expect(result).toMatchObject({ queued: false, duplicate: false })
    expect(siteStore.steers).toHaveLength(1)
    const rows = await messagesOf(thread!.id)
    expect(rows.find(m => m.id === result.messageId)).toMatchObject({ queueState: 'TAKEN', authorId: sam.id })
    expect(rows.some(m => m.kind === 'NOTICE')).toBe(true)
  })

  it('is admitted as before, for the lead to answer, when the run cannot take it or none is going', async () => {
    const going = await cast({ runtime: 'opencode' })
    const a = await admitMessage({ conversationId: going.thread!.id, text: 'hello', clientMessageId: 'm-1' }, going.sam.id)
    expect((await prisma.conversationMessage.findUniqueOrThrow({ where: { id: a.messageId } })).queueState).toBeNull()

    const idle = await cast({ runState: 'RUN_NONE' })
    const b = await admitMessage({ conversationId: idle.thread!.id, text: 'hello', clientMessageId: 'm-1' }, idle.sam.id)
    expect((await prisma.conversationMessage.findUniqueOrThrow({ where: { id: b.messageId } })).queueState).toBeNull()
    expect(siteStore.steers).toEqual([])
  })
})

describe('Whether the task page offers Steer', () => {
  it('to a member on the Claude harness; not on OpenCode or once the project is closed; and nothing to a Viewer or an outsider', async () => {
    const { sam, project, task } = await cast()
    await expect(getTaskSteer({ taskId: task.id }, ctx(sam))).resolves.toEqual({ offered: true, yours: null })
    const viewer = await createUserWithRole('MEMBER')
    await joinProjectAs(project.id, viewer.id, 'VIEWER')
    await expect(getTaskSteer({ taskId: task.id }, ctx(viewer))).rejects.toMatchObject({ statusCode: 404 })
    await prisma.project.update({ where: { id: project.id }, data: { closedAt: new Date() } })
    await expect(getTaskSteer({ taskId: task.id }, ctx(sam))).resolves.toEqual({ offered: false, yours: null })
    await prisma.project.update({ where: { id: project.id }, data: { accessLevel: 'PRIVATE' } })
    await expect(getTaskSteer({ taskId: task.id }, ctx(await createUserWithRole('MEMBER')))).rejects.toMatchObject({ statusCode: 404 })
    await expect(getTaskSteer({ taskId: task.id }, ctx(null))).rejects.toMatchObject({ statusCode: 401 })

    const open = await cast({ runtime: 'opencode' })
    await expect(getTaskSteer({ taskId: open.task.id }, ctx(open.sam))).resolves.toEqual({ offered: false, yours: null })
  })
})
