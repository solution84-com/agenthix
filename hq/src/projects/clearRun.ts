/**
 * Clears a failed or blocked run back to no run pending, and the reason of a start that never happened: a person's
 * Dismiss, or the task given to someone who doesn't run it.
 */
import { prisma } from 'wasp/server'
import { replaceTaskRequests } from '../agents/manifestRequests'
import { ANSWER_WAITS } from '../agents/taskExecutionReasons'
import { notifyBoardsOfTasks } from './boardNotify'
import { COULD_NOT_START } from './work/needPlaces'
import { withExecutionState } from './executionState'
import { LOST_ACCESS_REASON } from './taskOnBehalfOf'

/** False when there was none to clear: one blocked for lost access is a project admin's, and one waiting for an answer has its own way out. */
export async function clearEndedRun(taskId: string): Promise<boolean> {
  const { count } = await prisma.task.updateMany({
    where: {
      id: taskId,
      OR: [
        { runState: 'RUN_FAILED' },
        { runState: 'RUN_NONE', runStateReason: { in: [...COULD_NOT_START] } },
        { runState: 'RUN_BLOCKED', runStateReason: null },
        { runState: 'RUN_BLOCKED', NOT: { runStateReason: { in: [LOST_ACCESS_REASON, ...ANSWER_WAITS] } } },
      ],
    },
    data: withExecutionState({ runState: 'RUN_NONE', runStateReason: null }),
  })
  if (count === 0) return false
  await notifyBoardsOfTasks([taskId])
  // A request the run left unanswered is replaced, and leaves every list.
  await replaceTaskRequests(taskId)
  return true
}
