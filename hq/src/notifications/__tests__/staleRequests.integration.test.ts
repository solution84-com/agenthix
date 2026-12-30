/**
 * The check behind the clearing, against the real test database: a request left open after it stopped waiting — a
 * tool request once its task is not blocked or the newest run of its session is not pending approval, a waiting notice
 * once its task is no longer blocked or failed, a conversation's approval once its work waits no more — is never shown
 * or counted as waiting, and never put away when the site cannot be asked. Reading writes nothing: the bell's list,
 * Home's count and Needs attention all agree, and the rows stay as they were.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createProject, createSession, createUser, createTestTask, withOpener } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import { DEFAULT_SITE_ID } from '../../test/fakes/dispatchService'
import { addRun, makeSiteUnreachable, makeSiteReachable } from '../../test/fakes/siteRuntimeStore'
import { SETTER_LEFT_REASON } from '../../agents/taskExecutionReasons'
import { getNotifications } from '../queries'
import { sweepNotices } from '../noticeSweep'
import { staleRequestIds } from '../staleRequests'
import { getNeedsAttention } from '../needsAttention'
import { getHomeSignals } from '../../home/homeSignals'
import { countsOnBell, needsYou } from '../notificationKinds'

let number = 300
/** Each notice a moment after the last: two written in one millisecond have no newest. */
let made = 0
// A real key: two to six letters, as projectService requires and the notification links carry.
const letters = () => Array.from({ length: 6 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('')

async function setup(runState = 'RUN_BLOCKED') {
  const me = await createUser()
  const project = await createProject({ accessLevel: 'OPEN', key: letters() })
  await prisma.projectMember.create({ data: { projectId: project.id, userId: me.id } })
  const task = await createTestTask({ data: { title: 'Fix it', projectId: project.id, number: ++number, onBehalfOfUserId: me.id, runState } as any })
  const session = await createSession({ userId: me.id, taskId: task.id, sessionType: 'task' })
  const note = (type: string) => prisma.notification.create({
    data: { userId: me.id, type, createdAt: new Date(Date.now() + ++made), title: 't', body: 'b', actionUrl: `/tasks/${project.key}-${task.number}`, status: 'unread' },
  })
  return { me, session, note }
}

const read = (userId: string) => getNotifications(undefined as never, { user: { id: userId } } as never)

/** The status the list shows it with; its row must still be as it was. */
async function shownStatus(userId: string, id: string): Promise<string | undefined> {
  const before = await prisma.notification.findMany({ orderBy: { id: 'asc' } })
  const list = await read(userId)
  expect(await prisma.notification.findMany({ orderBy: { id: 'asc' } })).toEqual(before)
  return list.find(n => n.id === id)?.status
}

describe('requests that stopped waiting @SC-527 @SC-643', () => {
  it('shows as handled a tool request whose session has no run pending approval', async () => {
    const { me, session, note } = await setup()
    addRun(DEFAULT_SITE_ID, { id: `r-${session.id}`, sessionId: session.id, manifestStatus: 'REJECTED' } as never)
    const request = await note('tool_approval')

    expect(await shownStatus(me.id, request.id)).toBe('handled')
  })

  it('keeps a tool request whose run still waits for approval', async () => {
    const { me, session, note } = await setup()
    addRun(DEFAULT_SITE_ID, { id: `r-${session.id}`, sessionId: session.id, manifestStatus: 'PENDING_APPROVAL' } as never)
    const request = await note('tool_approval')

    expect(await shownStatus(me.id, request.id)).toBe('unread')
  })

  it('shows as handled a tool request a newer run of its session replaced, whatever the older row still says', async () => {
    const { me, session, note } = await setup()
    addRun(DEFAULT_SITE_ID, { id: `old-${session.id}`, sessionId: session.id, manifestStatus: 'PENDING_APPROVAL', createdAt: '2026-10-01T00:00:00.000Z' } as never)
    addRun(DEFAULT_SITE_ID, { id: `new-${session.id}`, sessionId: session.id, manifestStatus: 'APPROVED', createdAt: '2026-10-02T00:00:00.000Z' } as never)
    const request = await note('tool_approval')

    expect(await shownStatus(me.id, request.id)).toBe('handled')
  })

  it('shows as handled a tool request whose task was dismissed, even while its site still holds it pending', async () => {
    const { me, session, note } = await setup('RUN_NONE')
    addRun(DEFAULT_SITE_ID, { id: `r-${session.id}`, sessionId: session.id, manifestStatus: 'PENDING_APPROVAL' } as never)
    const request = await note('tool_approval')

    expect(await shownStatus(me.id, request.id)).toBe('handled')
  })

  it('never clears a request when the site cannot be asked', async () => {
    const { me, note } = await setup()
    makeSiteUnreachable(DEFAULT_SITE_ID)
    try {
      const request = await note('tool_approval')
      expect(await shownStatus(me.id, request.id)).toBe('unread')
    } finally {
      makeSiteReachable(DEFAULT_SITE_ID)
    }
  })

  it('shows as handled a waiting notice once its task is no longer blocked or failed', async () => {
    const { me, note } = await setup('RUN_NONE')
    const waiting = await note('task_waiting')

    expect(await shownStatus(me.id, waiting.id)).toBe('handled')
  })

  it('keeps a waiting notice of a start that was not made, until the task is run @SC-1803', async () => {
    const { me, session, note } = await setup('RUN_NONE')
    const waiting = await note('task_waiting')
    await prisma.task.update({ where: { id: session.taskId! }, data: { runStateReason: SETTER_LEFT_REASON } })
    await sweepNotices()
    expect(await shownStatus(me.id, waiting.id)).toBe('unread')

    await prisma.task.update({ where: { id: session.taskId! }, data: { runState: 'RUN_ACTIVE', runStateReason: null } })
    expect(await shownStatus(me.id, waiting.id)).toBe('handled')
  })

  it.each([
    ['done', { doneAt: new Date() }],
    ['archived', { archived: true }],
    ['given a new time', { scheduleNextDueAt: new Date(Date.now() + 3_600_000) }],
  ])('puts away the waiting notice of a start that was not made once its task is %s @SC-1803', async (_, data) => {
    const { me, session, note } = await setup('RUN_NONE')
    const waiting = await note('task_waiting')
    await prisma.task.update({ where: { id: session.taskId! }, data: { runStateReason: SETTER_LEFT_REASON, ...data } })
    expect(await shownStatus(me.id, waiting.id)).toBe('handled')
    await sweepNotices()
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: waiting.id } })).status).toBe('handled')
  })

  it('shows a request and a waiting notice whose task was deleted as over', async () => {
    const { me, session, note } = await setup()
    const request = await note('tool_approval')
    const waiting = await note('task_waiting')
    await prisma.agentSession.deleteMany({ where: { id: session.id } })
    await prisma.task.deleteMany({ where: { id: session.taskId! } })

    const list = await read(me.id)

    // Listed once, by its latest notice.
    expect(list.map(n => [n.id, n.status])).toEqual([[waiting.id, 'handled']])
  })

  it("shows as handled a conversation's approval whose work waits no more, or is gone", async () => {
    const me = await createUser()
    const conversation = await prisma.conversation.create({ data: withOpener({ home: 'PERSON', openedById: me.id, agentId: (await createAgent()).id }) })
    const approval = async (state: string) => {
      const operation = await prisma.operation.create({ data: {
        conversationId: conversation.id, kind: 'TOOL', toolName: 'update_task', state, mode: 'BACKGROUND', title: 'Rename', idempotencyKey: `k-${state}`, authorisedById: me.id,
      } as any })
      return { id: `n-${state}`, type: 'conversation_approval', actionUrl: null, subjectKey: null, operationId: operation.id }
    }
    const open = [await approval('WAITING_FOR_APPROVAL'), await approval('CANCELLED'), { id: 'n-gone', type: 'conversation_approval', actionUrl: null, subjectKey: null, operationId: 'no-such-work' }]

    expect(await staleRequestIds(open)).toEqual(['n-CANCELLED', 'n-gone'])
  })
})

describe('reading what needs a person writes nothing @SC-527 @SC-666', () => {
  it("an admin's list, Home's count and Needs attention agree on what waits, and leave every row as it was", async () => {
    const { me, session, note } = await setup()
    await prisma.userSettings.create({ data: { userId: me.id, role: 'ADMIN' } })
    await prisma.org.create({ data: { name: 'Acme', acknowledgedBypassedAgentIds: ['gone'] } })
    await createAgent({ approval: 'bypassed' })
    await prisma.invite.create({ data: { tokenHash: 'h', createdBy: me.id, createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) } })
    addRun(DEFAULT_SITE_ID, { id: `r-${session.id}`, sessionId: session.id, manifestStatus: 'PENDING_APPROVAL' } as never)
    // One task listed twice, and one answered whose clearing was missed.
    await note('task_waiting')
    await note('tool_approval')
    const latest = await note('tool_approval')
    const over = await createTestTask({ data: { title: 'Over', projectId: (await prisma.task.findFirstOrThrow({ where: { session: { id: session.id } } })).projectId, number: ++number, onBehalfOfUserId: me.id, runState: 'RUN_NONE' } as any })
    const key = (await prisma.project.findUniqueOrThrow({ where: { id: over.projectId } })).key
    await prisma.notification.create({ data: { userId: me.id, type: 'tool_approval', title: 't', body: 'b', actionUrl: `/tasks/${key}-${over.number}` } })
    const everything = async () => [
      await prisma.notification.findMany({ orderBy: { id: 'asc' } }), await prisma.org.findMany(), await prisma.task.findMany({ orderBy: { id: 'asc' } }),
    ]
    const before = await everything()
    const ctx = { user: { id: me.id } } as never

    const list = await read(me.id)
    const attention = await getNeedsAttention(undefined, ctx)
    const home = await getHomeSignals({ until: new Date(Date.now() + 1000).toISOString() } as never, ctx)

    expect(list.filter(needsYou).map(n => n.id)).toEqual([latest.id])
    expect(list.filter(countsOnBell)).toHaveLength(1)
    expect(attention.map(i => i.notificationIds)).toEqual([[latest.id]])
    expect(home.notificationsNeedingYou).toBe(1)
    expect(await everything()).toEqual(before)
  })
})
