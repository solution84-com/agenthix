/**
 * The task page's Steer (taskSteer.ts): `steerTaskRun` sends a person's message into the task's run going now, and
 * `getTaskSteer` tells the page whether to offer Steer at all. Who may is who may stop the run (`stopTask`): a Member
 * or Admin of the task's project, checked first, after signing in.
 */
import { HttpError, prisma } from 'wasp/server'
import { STEER_MAX_CHARS, type SteerTaskRunArgs, type SteerTaskRunResult, type TaskIdArgs } from '@agenthix/core'
import { requireTaskAccess, requireTaskVisible } from './resourceEntitlement'
import { mayWorkInProject } from './membership'
import { deliverSteer, harnessTakesSteer } from './taskSteer'
import { yourLastSteer, type YourSteer } from './taskSteerLine'

type Ctx = { user?: { id: string } | null }

/** The longest client message id taken, as a conversation message's. */
const CLIENT_ID_MAX = 100

function requireSteer(args: SteerTaskRunArgs): SteerTaskRunArgs {
  const taskId = typeof args?.taskId === 'string' ? args.taskId : ''
  if (!taskId) throw new HttpError(400, 'A steer names its task')
  const text = typeof args.text === 'string' ? args.text.trim() : ''
  if (text === '') throw new HttpError(400, 'Write a message to send')
  if (text.length > STEER_MAX_CHARS) throw new HttpError(400, `A message can be at most ${STEER_MAX_CHARS} characters`)
  const clientMessageId = args.clientMessageId
  if (typeof clientMessageId !== 'string' || clientMessageId === '' || clientMessageId.length > CLIENT_ID_MAX) {
    throw new HttpError(400, 'A message needs the id its client gave it')
  }
  return { taskId, text, clientMessageId }
}

export const steerTaskRun = async (args: SteerTaskRunArgs, context: Ctx): Promise<SteerTaskRunResult> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  await requireTaskAccess(typeof args?.taskId === 'string' ? args.taskId : '', userId, "Steering this task's run")
  const steer = requireSteer(args)
  const outcome = await deliverSteer({ ...steer, userId })
  if (!outcome.delivered) throw new HttpError(outcome.status, outcome.refusal)
  return { delivered: true, messageId: outcome.message?.id ?? null }
}

/**
 * Whether the task page offers Steer for the run going: the viewer may work in the project, and its harness takes one.
 * `yours`: the viewer's own last steer of the run going, for Now's "You steered at 10:42: …"; null when they sent none.
 */
export type TaskSteerView = { offered: boolean; yours: YourSteer | null }

export const getTaskSteer = async (args: TaskIdArgs, context: Ctx): Promise<TaskSteerView> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const taskId = typeof args?.taskId === 'string' ? args.taskId : ''
  const projectId = await requireTaskVisible(taskId, context.user.id)
  if (!(await mayWorkInProject(projectId, context.user.id))) return { offered: false, yours: null }
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { runState: true, runId: true } })
  const yours = task?.runState === 'RUN_ACTIVE' && task.runId ? await yourLastSteer(taskId, task.runId, context.user.id) : null
  return { offered: await harnessTakesSteer(taskId), yours }
}
