/**
 * An agent told that its Computer waits for room does what it can and ends its turn. Once the Computer runs, a task goes
 * on by itself, as the same person's; of a conversation's, its person is told, since nothing is said there without them.
 */
import { prisma } from 'wasp/server'
import { isAnswerWait } from '../agents/taskExecutionReasons'
import { runTaskAgain } from '../branches/clashAsk'
import { COMPUTER_NOTIFICATION_TYPES } from '../notifications/notificationKinds'
import { raisePersistentNotification } from '../notifications/persistent'
import { createTaskComment } from '../projects/taskStateService'
import { isActivePerson } from '../server/identity/people'
import { Logger } from '../server/utils/logger'

const logger = new Logger('Computers')

/** Answers the subjects of the notifications that are still so. */
export async function resumeThoseWaiting(): Promise<string[]> {
  const about: string[] = []
  const waited = await prisma.computerUse.findMany({
    where: { waitedAt: { not: null }, computer: { state: 'RUNNING' } },
    include: { computer: { select: { project: { select: { name: true, key: true } } } }, session: { select: { conversationId: true, agent: { select: { name: true } }, task: { select: { id: true, runState: true, runStateReason: true, assignedAgentId: true, archived: true, doneAt: true } } } } },
  })
  for (const use of waited) {
    const { task, conversationId, agent } = use.session
    if (task) {
      // One that still runs finds out by itself; if it ends first, a later pass is here again.
      if (task.runState === 'RUN_ACTIVE' || task.runState === 'RUN_QUEUED') continue
      const { count } = await prisma.computerUse.updateMany({ where: { id: use.id, waitedAt: use.waitedAt }, data: { waitedAt: null } })
      if (!count || task.archived || task.doneAt) continue
      // Another agent's by now, or waiting for an answer, which starts its next run: nothing carries on here, so nothing says so.
      if (task.assignedAgentId !== use.agentId || isAnswerWait(task.runStateReason)) continue
      try {
        await createTaskComment({ taskId: task.id, authorType: 'AGENT', agentId: use.agentId, content: 'The Computer I was waiting for is running now, so I am carrying on.' })
        await runTaskAgain(task.id, use.forUserId, 'queued since the Computer it waited for is running')
      } catch (err) {
        logger.warn(`task ${task.id} did not go on with its Computer: ${err instanceof Error ? err.message : String(err)}`)
      }
      continue
    }
    if (!conversationId) continue
    // One notice for a conversation, however many sessions of it waited.
    const subject = `${use.computerId}:${conversationId}`
    about.push(subject)
    if (await isActivePerson(use.forUserId)) {
      await raisePersistentNotification([use.forUserId], {
        type: COMPUTER_NOTIFICATION_TYPES.ready, subjectKey: subject, dismissible: true, title: `${use.computer.project.name}'s Computer is running`,
        body: `${agent.name} was waiting for it. Tell it to carry on.`, actionLabel: 'Open', actionUrl: `/projects/${encodeURIComponent(use.computer.project.key)}/t/${encodeURIComponent(conversationId)}`,
      })
    }
  }
  return about
}
