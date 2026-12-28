/**
 * A connected agent says how its work on a task goes (Home and Questions spec, R2 to R4, O13): `report_work`, a connection's alone. The
 * first word of it on a task no agent has makes it that task's agent. It never moves the task: the answer reminds it.
 */
import { prisma } from 'wasp/server'
import type { AgentReportState } from '@agenthix/core'
import { triggerSnapshotPush } from '../../server/dashboard/debouncedPush'
import { peopleByIds } from '../../server/identity/people'
import { asControlPlane } from '../../server/controlplane/asControlPlane'
import { callerActor } from '../../server/controlplane/runOnBehalfOf'
import { loadTaskScoped } from '../../server/controlplane/taskScoped'
import { ControlPlaneError, type CallerContext } from '../../server/controlplane/types'
import { webAddress } from '../../questions/questionArgs'
import { notifyBoardsOfTasks } from '../boardNotify'
import { assignTask } from './assign'
import { heldAs, holderOf, sameHolder, type Holder } from './holder'
import { callingAgent } from './toolHolder'
import { LINK_MAX, WHERE_MAX, type ReportWords } from './reportToolSchemas'

const NOTHING = 'Nothing was recorded.'
const STATE: Record<ReportWords, AgentReportState> = { running: 'RUNNING', needs_you: 'NEEDS_YOU', stopped: 'STOPPED' }

async function nameOf(h: NonNullable<Holder>): Promise<string> {
  if (h.kind === 'agent') return (await prisma.agent.findUnique({ where: { id: h.agentId }, select: { name: true } }))?.name ?? 'Another agent'
  return `${h.name}, for ${(await peopleByIds([h.userId])).get(h.userId)?.name ?? 'someone else'},`
}

const otherHasIt = async (h: NonNullable<Holder>) =>
  new ControlPlaneError('conflict', `${await nameOf(h)} is this task’s agent, not you. Don’t work on it as well: ask whoever owns it, or work on another. ${NOTHING}`)

type ReportArgs = { taskId: string; state: ReportWords; where?: string; link?: string }

async function reportWorkOp(ctx: CallerContext, args: ReportArgs) {
  if (ctx.kind !== 'connection') throw new ControlPlaneError('forbidden', "report_work is used through a person's own connection only")
  const { id } = await loadTaskScoped(ctx, args.taskId, 'report_work', 'work')
  const state = STATE[args.state]
  if (!state) throw new ControlPlaneError('invalid', `state is running, needs_you or stopped. ${NOTHING}`)
  const where = args.where?.trim() || null, given = args.link?.trim() || null
  const link = given && webAddress(given)
  if ((where?.length ?? 0) > WHERE_MAX) throw new ControlPlaneError('invalid', `where is at most ${WHERE_MAX} characters. ${NOTHING}`)
  if (given && (!link || link.length > LINK_MAX)) throw new ControlPlaneError('invalid', `link is a web address, starting with https://. ${NOTHING}`)

  const me = callingAgent(ctx)
  const read = () => prisma.task.findUniqueOrThrow({
    where: { id }, select: { state: true, archived: true, assignedAgentId: true, assignedUserId: true, assignedConnectionId: true, assignedViaConnection: true },
  })
  const task = await read()
  if (task.archived) throw new ControlPlaneError('invalid', `That task is archived. ${NOTHING}`)
  if (task.state === 'DONE' && state !== 'STOPPED') throw new ControlPlaneError('invalid', `That task is done. If there is more to do, move it back with update_task first. ${NOTHING}`)
  const now = holderOf(task)
  if (now && !sameHolder(now, me)) throw await otherHasIt(now)
  if (!now) {
    if (state === 'STOPPED') throw new ControlPlaneError('invalid', `You are not this task’s agent, so there is nothing of yours to stop. ${NOTHING}`)
    await asControlPlane(() => assignTask({ taskId: id, to: me, actor: callerActor(ctx), seen: heldAs({}) })).catch(async e => {
      // Someone chose another meanwhile: they are who has it.
      const taken = holderOf(await read())
      throw taken && !sameHolder(taken, me) ? await otherHasIt(taken) : e
    })
  }
  const { count } = await prisma.task.updateMany({
    where: { id, assignedConnectionId: ctx.connection.connectionId },
    data: { reportedState: state, reportedWhere: where, reportedLink: link, reportedAt: new Date() },
  })
  if (count === 0) {
    const taken = holderOf(await read())
    throw taken ? await otherHasIt(taken) : new ControlPlaneError('conflict', `Someone took this task off you just now. ${NOTHING}`)
  }
  await notifyBoardsOfTasks([id])
  triggerSnapshotPush()
  return { taskId: id, reported: args.state, ...(now ? {} : { note: 'You are now this task’s agent.' }), next: nextOf(state, task.state) }
}

/** What it does itself, since a report moves nothing. */
function nextOf(state: AgentReportState, stage: string): string {
  if (state === 'NEEDS_YOU') return 'If it is an answer you need, ask it with ask_question too, with this taskId and heldUpMinutes, about how much work waits for it: your person sees it in Agenthix. Report running when you go on.'
  if (state === 'STOPPED') return stage === 'DONE' ? 'Nothing more to do.' : 'If the work is finished, move the task to Done with update_task. If it isn’t, say where it stands with add_comment.'
  const move = stage === 'IN_PROGRESS' ? '' : 'Move the task to In progress with update_task: reporting doesn’t. '
  return `${move}Report again now and then while you work: after 10 minutes of silence it shows when you were last heard from. Report stopped when you stop.`
}

export const REPORT_TOOL_OPERATIONS = { report_work: reportWorkOp }
