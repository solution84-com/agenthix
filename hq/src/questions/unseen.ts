/**
 * Questions for someone who can no longer answer them: they left the organisation, or the project's tasks are not theirs
 * to see any more. Nobody else may answer, so a task that waits for one would wait for ever: each goes back to the
 * agent that asked, as "Not me" sends it, and the task carries on.
 */
import { prisma } from 'wasp/server'
import { isProjectVisibleTo } from '../projects/membership'
import { isActivePerson } from '../server/identity/people'
import { Logger } from '../server/utils/logger'
import { ANSWER_WAITS } from '../agents/taskExecutionReasons'
import { wakeIfAnswered } from '../conversations/agentConversations/wake'
import { OPEN_PROJECT } from '../projects/closedProject'
import { settleQuestion } from './settle'

const logger = new Logger('Questions')

/**
 * Called once a change that may end someone's sight of a project has been made, and their tasks have gone where they
 * go: a task that carries on then does so as its owner's. Best effort, since that change stands. In a closed project
 * nothing runs and every question waits as it is, until it is reopened (`questionsOnReopen`).
 */
export async function sendBackUnseen(where: { projectId?: string; forUserId?: string }): Promise<void> {
  try {
    const open = await prisma.question.findMany({ where: { ...where, state: 'OPEN', project: OPEN_PROJECT }, select: { id: true, projectId: true, forUserId: true } })
    for (const q of open) {
      if ((await isActivePerson(q.forUserId)) && (await isProjectVisibleTo(q.projectId, q.forUserId))) continue
      // One settled at the same moment needs nothing more.
      await settleQuestion(q.id, 'NOT_THEIRS', null).catch(err => logger.warn(`could not send question ${q.id} back`, err))
    }
  } catch (err) {
    logger.error('could not send back the questions of someone who can no longer answer them', err)
  }
}

/** Reopened: what ended while it was closed is made good, and a task whose questions are all settled by now carries on. */
export async function questionsOnReopen(projectId: string): Promise<void> {
  await sendBackUnseen({ projectId })
  const waiting = await prisma.task.findMany({ where: { projectId, runState: 'RUN_BLOCKED', runStateReason: { in: [...ANSWER_WAITS] } }, select: { id: true } })
  for (const t of waiting) await wakeIfAnswered(t.id, false)
}
