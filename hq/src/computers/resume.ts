/**
 * An agent told that its Computer waits for room does what it can and ends its turn. Once the Computer runs, a task goes
 * on by itself, as the same person's; of a conversation's, its person is told, since nothing is said there without them.
 * One that ended before it ran will not come: nothing goes on by itself, and the person is told why, once.
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { isAnswerWait } from '../agents/taskExecutionReasons'
import { runTaskAgain } from '../branches/clashAsk'
import { COMPUTER_NOTIFICATION_TYPES, OPEN_STATUSES, taskActionUrl } from '../notifications/notificationKinds'
import { raisePersistentNotification } from '../notifications/persistent'
import { usernames } from '../projects/onBehalfOfOperations'
import { createTaskComment } from '../projects/taskStateService'
import { isActivePerson } from '../server/identity/people'
import { Logger } from '../server/utils/logger'
import { endWords } from './pages/computerWords'

const logger = new Logger('Computers')
const { ready, wontCome } = COMPUTER_NOTIFICATION_TYPES

const WITH = {
  computer: { select: { state: true, startedAt: true, endedWhy: true, endedByUserId: true, project: { select: { name: true, key: true } } } },
  session: { select: { conversationId: true, agent: { select: { name: true } }, task: { select: { id: true, number: true, runState: true, runStateReason: true, assignedAgentId: true, archived: true, doneAt: true, project: { select: { key: true } } } } } },
} as const
type Use = Prisma.ComputerUseGetPayload<{ include: typeof WITH }>
type Task = NonNullable<Use['session']['task']>

const runs = (task: Task) => task.runState === 'RUN_ACTIVE' || task.runState === 'RUN_QUEUED'
const over = (task: Task) => task.archived || task.doneAt !== null
const conversationUrl = (use: Use) => `/projects/${encodeURIComponent(use.computer.project.key)}/t/${encodeURIComponent(use.session.conversationId!)}`

/** Answers the kinds and subjects of the notifications that are still so. */
export async function resumeThoseWaiting(): Promise<string[]> {
  const about: string[] = []
  const waited = await prisma.computerUse.findMany({
    where: { waitedAt: { not: null }, computer: { OR: [{ state: 'RUNNING' }, { state: 'ENDED', project: { closedAt: null } }] } }, include: WITH, orderBy: { joinedAt: 'asc' },
  })
  for (const use of waited) {
    const { task, conversationId, agent } = use.session
    // One that still runs finds out by itself; if it ends first, a later pass is here again.
    if (task && runs(task)) continue
    if (use.computer.state === 'ENDED') {
      try {
        await sayItWillNotCome(use)
      } catch (err) {
        logger.warn(`nobody was told that Computer ${use.computerId} will not come: ${err instanceof Error ? err.message : String(err)}`)
      }
      continue
    }
    if (task) {
      const { count } = await prisma.computerUse.updateMany({ where: { id: use.id, waitedAt: use.waitedAt }, data: { waitedAt: null } })
      // Another agent's by now, or waiting for an answer, which starts its next run: nothing carries on here, so nothing says so.
      if (!count || !isStillIts(task, use)) continue
      try {
        if (!(await runTaskAgain(task.id, use.forUserId, 'queued since the Computer it waited for is running'))) continue
        await createTaskComment({ taskId: task.id, authorType: 'AGENT', agentId: use.agentId, content: 'The Computer I was waiting for is running now, so I am carrying on.' })
      } catch (err) {
        logger.warn(`task ${task.id} did not go on with its Computer: ${err instanceof Error ? err.message : String(err)}`)
      }
      continue
    }
    if (!conversationId) continue
    // One notice for a conversation, however many sessions of it waited.
    const subject = `${use.computerId}:${conversationId}`
    about.push(`${ready} ${subject}`)
    if (!(await isActivePerson(use.forUserId).catch(() => false))) continue
    try {
      await raisePersistentNotification([use.forUserId], {
        type: ready, subjectKey: subject, dismissible: true, title: `${use.computer.project.name}'s Computer is running`,
        body: `${agent.name} was waiting for it. Tell it to carry on.`, actionLabel: 'Open', actionUrl: conversationUrl(use),
      })
    } catch (err) {
      logger.warn(`nobody was told that Computer ${use.computerId} runs: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return [...about, ...await stillWithout()]
}

const isStillIts = (task: Task, use: Use) => !over(task) && task.assignedAgentId === use.agentId && !isAnswerWait(task.runStateReason)

/** The same work's: a task's session, or all of the person's in the conversation. */
const sameWork = ({ session, sessionId, forUserId }: Use): Prisma.ComputerUseWhereInput =>
  (session.task || !session.conversationId ? { sessionId } : { forUserId, session: { conversationId: session.conversationId, taskId: null } })
/** Its work has joined another Computer since. */
const joinedAnother = async (use: Use) => (await prisma.computerUse.count({ where: { ...sameWork(use), computerId: { not: use.computerId }, joinedAt: { gt: use.joinedAt } } })) > 0

async function sayItWillNotCome(use: Use): Promise<void> {
  const { computer, session: { task, conversationId, agent } } = use
  // Another session of the same work was told of in this pass.
  if (!(await prisma.computerUse.count({ where: { id: use.id, waitedAt: { not: null } } }))) return
  const noLongerWaits = async () => (await prisma.computerUse.updateMany({ where: { ...sameWork(use), computerId: use.computerId, waitedAt: { not: null } }, data: { waitedAt: null } })).count > 0
  // A conversation's person was told that it ran, and it ended since as any does.
  const nothingToSay = computer.endedWhy === 'projectClosed' || (task ? !isStillIts(task, use) : !conversationId || computer.startedAt !== null) || await joinedAnother(use)
  if (nothingToSay) {
    await noLongerWaits()
    return
  }
  const by = computer.endedByUserId ? (await usernames([computer.endedByUserId])).get(computer.endedByUserId) ?? null : null
  // Nothing was on one that never ran, so nothing of it is gone.
  const why = computer.endedWhy === 'lost' && !computer.startedAt ? 'It was lost while it was starting.' : endWords({ why: computer.endedWhy, by, saved: [], gaveUpWork: false })
  if (await isActivePerson(use.forUserId)) {
    const key = task && `${task.project.key}-${task.number}`
    await raisePersistentNotification([use.forUserId], {
      type: wontCome, subjectKey: use.id, dismissible: true, title: `${computer.project.name}'s Computer will not come`,
      body: `${agent.name} was waiting for it${key ? ` for ${key}` : ''}. ${why} ${key ? 'The task does not go on by itself.' : 'Tell it how to go on.'}`,
      actionLabel: 'Open', actionUrl: key ? taskActionUrl(key) : conversationUrl(use),
    })
  }
  // Only now, so that a stop before the person was told leaves it to the next pass, which raises the same one.
  if (await noLongerWaits() && task) await createTaskComment({ taskId: task.id, authorType: 'AGENT', agentId: use.agentId, content: `The Computer I was waiting for will not come. ${why} I do not go on by myself: run this task again when I should.` })
}

/** Those told so whose work has not gone on since. */
async function stillWithout(): Promise<string[]> {
  const told = await prisma.notification.findMany({ where: { type: wontCome, status: { in: [...OPEN_STATUSES] }, subjectKey: { not: null } }, select: { subjectKey: true } })
  const uses = told.length ? await prisma.computerUse.findMany({ where: { id: { in: told.map(n => n.subjectKey!) } }, include: WITH }) : []
  const still: string[] = []
  for (const use of uses) {
    const { task } = use.session
    if (!(task && (runs(task) || over(task))) && !(await joinedAnother(use))) still.push(`${wontCome} ${use.id}`)
  }
  return still
}
