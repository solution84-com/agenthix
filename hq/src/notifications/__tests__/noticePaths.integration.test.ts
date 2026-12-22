/**
 * A task's and a conversation's notices are cleared where they stop waiting, on every path, against the real test
 * database: a newer notice, an answer, Dismiss, Run again, Stop, a newer message in the session, the run's end, the
 * loss of the task, its session or its agent. Each test looks at the stored row and never reads the list, which would
 * hide a path that left one open.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createProject, createSession, createTestTask, createUser, createUserWithRole, withOpener } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../conversations/coordinator/scheduler', () => ({ scheduleConversation: vi.fn(), stopRunningTurn: vi.fn() }))

import { DEFAULT_SITE_ID, dispatchChatRun } from '../../test/fakes/dispatchService'
import { addRun, addSession, addTranscript } from '../../test/fakes/siteRuntimeStore'
import { notifyApprovalWaiting } from '../../agents/approvalNotification'
import { notifyTaskWaiting } from '../../agents/taskWaitingNotification'
import { approveRequest, rejectRequest } from '../../agents/manifestActions'
import { releaseTaskFromReplacedRequest } from '../../agents/manifestRequests'
import { deleteAgent } from '../../agents/agentService'
import { dismissTaskRun } from '../../projects/dismissTaskRun'
import { runTask } from '../../projects/actions'
import { stopTask } from '../../projects/stopTask'
import { deleteTask } from '../../projects/taskService'
import { notifyBoardsOfTasks, notifyProjectBoards } from '../../projects/boardNotify'
import { triggerAgentRun } from '../../sessions/runActions'
import { summariseConversation } from '../../sessions/conversationActions'
import { settleOperation } from '../../conversations/coordinator/mailbox'
import { attachStartedRun } from '../../conversations/work/tasks/taskOperations'
import { taskRequestAnswered } from '../../conversations/work/tasks/requestAnswered'
import { notifyCard } from '../../conversations/coordinator/notify'
import { appendMessage } from '../../conversations/store/messages'
import { sealText } from '../../conversations/sealing'
import { settleAllTaskNotices } from '../taskNotices'

let number = 500

async function setup(state: Record<string, unknown> = {}) {
  const me = await createUserWithRole('MEMBER')
  const colleague = await createUserWithRole('MEMBER')
  const agent = await createAgent()
  const project = await createProject({ accessLevel: 'OPEN' })
  await prisma.projectMember.createMany({ data: [me, colleague].map(p => ({ projectId: project.id, userId: p.id })) })
  const task = await createTestTask({ data: {
    title: 'Fix it', projectId: project.id, number: ++number, onBehalfOfUserId: me.id, assignedAgentId: agent.id,
    runState: 'RUN_BLOCKED', runStateReason: 'Awaiting tool approval', ...state,
  } as any })
  const session = await createSession({
    userId: me.id, agentId: agent.id, taskId: task.id, sessionType: 'task', primaryOwnerType: 'project', primaryOwnerId: project.id,
  })
  addSession(DEFAULT_SITE_ID, { id: session.id } as never)
  const note = (type: string, userId = me.id) => prisma.notification.create({
    data: { userId, type, title: 't', body: 'b', actionUrl: `/tasks/${project.key}-${task.number}` },
  })
  /** The run that asked, still pending on the site; `task` false is one a message into the session started. */
  const asked = async (ofTask = true) => {
    const run = addRun(DEFAULT_SITE_ID, {
      id: `asked-${task.id}`, sessionId: session.id, agentId: agent.id, taskId: ofTask ? task.id : null,
      status: 'COMPLETED', manifestStatus: 'PENDING_APPROVAL', pendingManifest: { tools: [{ name: 'bash' }], bashPatterns: [] },
    } as never)
    if (ofTask) await prisma.taskComment.create({ data: { taskId: task.id, authorType: 'AGENT', agentId: agent.id, runId: run.id, content: 'asked' } as any })
    return run
  }
  const ctx = { user: me, entities: { Task: prisma.task, Agent: prisma.agent, AgentSession: prisma.agentSession } } as any
  return { me, colleague, agent, project, task, session, note, asked, ctx }
}

const statusOf = async (id: string) => (await prisma.notification.findUniqueOrThrow({ where: { id } })).status
const openTypes = async (actionUrl: string) =>
  (await prisma.notification.findMany({ where: { actionUrl, status: { in: ['unread', 'read'] } }, orderBy: { createdAt: 'asc' } })).map(n => [n.type, n.userId])

describe('a newer notice of the task replaces the older ones @SC-527', () => {
  it('when a tool request is raised, whoever the older ones went to', async () => {
    const { me, colleague, agent, project, task, note } = await setup()
    const older = [await note('tool_approval'), await note('tool_approval', colleague.id), await note('task_waiting')]

    await notifyApprovalWaiting(task.id, agent.id, 'to test it')

    expect(await Promise.all(older.map(n => statusOf(n.id)))).toEqual(['handled', 'handled', 'handled'])
    expect(await openTypes(`/tasks/${project.key}-${task.number}`)).toEqual([['tool_approval', me.id]])
  })

  it('when a waiting notice is raised, and one already standing for its person is kept and not doubled', async () => {
    const { me, colleague, project, task, note } = await setup()
    const request = await note('tool_approval', colleague.id)
    const standing = await note('task_waiting')

    await notifyTaskWaiting(task.id, 'Stopped at its time limit')

    expect(await statusOf(request.id)).toBe('handled')
    expect(await statusOf(standing.id)).toBe('unread')
    expect(await openTypes(`/tasks/${project.key}-${task.number}`)).toEqual([['task_waiting', me.id]])
  })
})

describe('an answered request is cleared for everyone it went to @SC-527', () => {
  it.each([['a task run', true], ['a run a message started', false]])('approving the request of %s', async (_, ofTask) => {
    const { me, colleague, session, note, asked } = await setup()
    const run = await asked(ofTask)
    const notices = [await note('tool_approval'), await note('tool_approval', colleague.id)]

    await approveRequest({ runId: run.id, sessionId: session.id }, me.id)

    expect(await Promise.all(notices.map(n => statusOf(n.id)))).toEqual(['handled', 'handled'])
  })

  it('approving one whose next run then cannot start: the answer stands, so nothing waits', async () => {
    const { me, session, note, asked } = await setup()
    const run = await asked(false)
    const notice = await note('tool_approval')
    dispatchChatRun.mockRejectedValueOnce(new Error('the site went away'))

    await expect(approveRequest({ runId: run.id, sessionId: session.id }, me.id)).rejects.toThrow()

    expect(run.manifestStatus).toBe('APPROVED')
    expect(await statusOf(notice.id)).toBe('handled')
  })

  it.each([['a task run', true], ['a run a message started', false]])('declining the request of %s', async (_, ofTask) => {
    const { me, session, note, asked } = await setup()
    const run = await asked(ofTask)
    const notice = await note('tool_approval')

    await rejectRequest({ runId: run.id, sessionId: session.id, reason: 'No' }, me.id)

    expect(await statusOf(notice.id)).toBe('handled')
  })
})

describe('what a person does to the task clears its notices @SC-527 @SC-643', () => {
  it('Dismiss', async () => {
    const { task, note, asked, ctx } = await setup()
    await asked()
    const notices = [await note('tool_approval'), await note('task_waiting')]
    await dismissTaskRun({ taskId: task.id }, ctx)
    expect(await Promise.all(notices.map(n => statusOf(n.id)))).toEqual(['handled', 'handled'])
  })

  it('Run again', async () => {
    const { task, note, ctx } = await setup({ runState: 'RUN_FAILED', runStateReason: 'run failed' })
    const notice = await note('task_waiting')
    await runTask({ taskId: task.id }, ctx)
    expect(await statusOf(notice.id)).toBe('handled')
  })

  it('Stop', async () => {
    const { task, note, ctx } = await setup({ runState: 'RUN_ACTIVE', runStateReason: null })
    const notice = await note('task_waiting')
    await stopTask({ taskId: task.id }, ctx)
    expect(await statusOf(notice.id)).toBe('handled')
  })

  it('a message into its session', async () => {
    const { session, note, ctx } = await setup()
    const notice = await note('tool_approval')
    await triggerAgentRun({ sessionId: session.id, inputText: 'Carry on without it' }, ctx)
    expect(await statusOf(notice.id)).toBe('handled')
  })

  it('Summarise now, which starts a run in its session as a message does', async () => {
    const { session, note, ctx } = await setup()
    addTranscript(DEFAULT_SITE_ID, session.id, [])
    const notice = await note('tool_approval')
    await summariseConversation({ sessionId: session.id }, ctx)
    expect(await statusOf(notice.id)).toBe('handled')
  })

  it('a message into the session of a task that waits for something else: the request goes, what the task waits for stays', async () => {
    const { task, note } = await setup({ runStateReason: 'Stopped at its time limit' })
    const [request, waiting] = [await note('tool_approval'), await note('task_waiting')]
    await releaseTaskFromReplacedRequest(task.id)
    expect([await statusOf(request.id), await statusOf(waiting.id)]).toEqual(['handled', 'unread'])
  })

  it('deleting the task', async () => {
    const { task, note } = await setup()
    const notices = [await note('tool_approval'), await note('task_waiting')]
    await deleteTask(task.id)
    expect(await Promise.all(notices.map(n => statusOf(n.id)))).toEqual(['handled', 'handled'])
  })

  it("deleting its agent, whose sessions go with it: no run is left to answer, and the task's own notice stays", async () => {
    const { agent, note } = await setup()
    const [request, waiting] = [await note('tool_approval'), await note('task_waiting')]
    await deleteAgent(agent.id)
    expect([await statusOf(request.id), await statusOf(waiting.id)]).toEqual(['handled', 'unread'])
  })
})

describe("a task's run state settles its notices wherever it is written @SC-527", () => {
  const OVER = { RUN_NONE: ['handled', 'handled'], RUN_QUEUED: ['handled', 'handled'], RUN_ACTIVE: ['handled', 'handled'], RUN_FAILED: ['handled', 'unread'], RUN_BLOCKED: ['unread', 'unread'] }

  it.each(Object.entries(OVER))('%s leaves a tool request and a waiting notice %j, told by task or by project', async (runState, expected) => {
    for (const byProject of [false, true]) {
      const { project, task, note } = await setup()
      const notices = [await note('tool_approval'), await note('task_waiting')]
      await prisma.task.update({ where: { id: task.id }, data: { runState: runState as never } })
      await (byProject ? notifyProjectBoards(project.id) : notifyBoardsOfTasks([task.id]))
      expect(await Promise.all(notices.map(n => statusOf(n.id)))).toEqual(expected)
    }
  })

  it("leaves other tasks' notices, other kinds and dismissed ones alone", async () => {
    const changed = await setup({ runState: 'RUN_NONE' })
    const other = await setup({ runState: 'RUN_NONE' })
    const elsewhere = await other.note('tool_approval')
    const mention = await changed.note('task_mention')
    const dismissed = await changed.note('task_waiting')
    await prisma.notification.update({ where: { id: dismissed.id }, data: { status: 'dismissed' } })

    await notifyBoardsOfTasks([changed.task.id])

    expect([await statusOf(elsewhere.id), await statusOf(mention.id), await statusOf(dismissed.id)]).toEqual(['unread', 'unread', 'dismissed'])
  })

  it('the sweep clears those left open before, a deleted task\'s included, and keeps what still waits', async () => {
    const over = await setup({ runState: 'RUN_NONE' })
    const waits = await setup()
    const [left, stays] = [await over.note('tool_approval'), await waits.note('tool_approval')]
    const gone = await prisma.notification.create({ data: { userId: over.me.id, type: 'task_waiting', title: 't', body: 'b', actionUrl: '/tasks/GONE-1' } })

    await settleAllTaskNotices()

    expect([await statusOf(left.id), await statusOf(gone.id), await statusOf(stays.id)]).toEqual(['handled', 'handled', 'unread'])
  })
})

describe("a conversation's approval is cleared whatever ends its wait @SC-527", () => {
  async function waiting(kind: 'TASK' | 'TOOL' = 'TOOL') {
    const { me, agent, task } = await setup()
    const conversation = await prisma.conversation.create({ data: withOpener({ home: 'PERSON', openedById: me.id, agentId: agent.id }) })
    const operation = await prisma.operation.create({ data: {
      conversationId: conversation.id, kind, toolName: 'update_task', state: 'WAITING_FOR_APPROVAL', mode: 'BACKGROUND', title: sealText('Rename'), idempotencyKey: `k-${task.id}`,
      authorisedById: me.id, ...(kind === 'TASK' ? { taskId: task.id, runId: 'asked' } : {}),
    } as any })
    const notice = await prisma.notification.create({ data: {
      userId: me.id, type: 'conversation_approval', title: 't', body: 'b', conversationId: conversation.id, operationId: operation.id,
    } })
    return { task, operation, notice }
  }

  it('its work ends, by anything', async () => {
    const { operation, notice } = await waiting()
    await settleOperation(operation.id, { state: 'FAILED', error: 'It was replaced' })
    expect(await statusOf(notice.id)).toBe('handled')
  })

  it("its task's request is approved on the task's own card", async () => {
    const { notice } = await waiting('TASK')
    await taskRequestAnswered('asked', 'approve')
    expect(await statusOf(notice.id)).toBe('handled')
  })

  it('it was answered while the reply presenting it was still being written: the notice asks for nothing', async () => {
    const { operation, notice } = await waiting()
    await prisma.notification.delete({ where: { id: notice.id } })
    const { conversationId } = operation
    await prisma.conversationMember.createMany({ data: [{ conversationId, personId: operation.authorisedById!, role: 'ADMIN' }] as any, skipDuplicates: true })
    await prisma.operation.update({ where: { id: operation.id }, data: { state: 'CANCELLED' } })
    const { message } = await appendMessage({
      conversationId, role: 'PLATFORM', kind: 'APPROVAL_REQUEST', operationId: operation.id,
      body: { title: 'Rename', toolName: 'update_task', summary: 'Rename the task' } as any,
    })
    await notifyCard({ conversationId, card: message as never, line: 'Rename?', approval: true })
    expect((await prisma.notification.findMany({ where: { operationId: operation.id } })).map(n => n.type)).toEqual(['conversation_result'])
  })

  it('a newer run of its task starts', async () => {
    const { task, notice } = await waiting('TASK')
    await attachStartedRun(task.id, 'newer', DEFAULT_SITE_ID)
    expect(await statusOf(notice.id)).toBe('handled')
  })
})
