/** What works on a project's files, asked before its home changes (moveHome.ts), in the process of the machine that keeps them. */
import { prisma } from '#db'
import type { WaitsFor } from '@agenthix/core'
import { hereInCluster } from '../../agents/cluster/here'
import { dropPlace } from '../../agents/cluster/sweep'
import { agentContainerManager } from '../../agents/runtime/AgentContainerManager'
import { UNFINISHED_STATES } from '../../executor/runRecord'
import { Logger } from '../utils/logger'

const logger = new Logger('Moving')

/** After "Paused for": hq reads that a run ended so, and starts it again once the project has moved. */
const PAUSED_BY = 'the move of its files to another machine'

export type Quiet = {
  /** Something works on its files, or is yet to. */
  busy: boolean
  /** What that is, when it is known. */
  by?: WaitsFor
  /** Differs once anything has. */
  runs: string
}

const ofProject = (projectId: string) => ({ ownerType: 'project' as const, ownerId: projectId })
const going = (projectId: string) => ({ session: { primaryOwnerType: 'project' as const, primaryOwnerId: projectId }, status: { in: ['PENDING' as const, 'RUNNING' as const] } })
const unfinished = (projectId: string) => ({ ...ofProject(projectId), state: { in: UNFINISHED_STATES } })

/**
 * With nothing at work, its idle containers are removed too: they would still see the folders of the old home.
 * `stopped`: its work was stopped, so a branch whose commits are not brought back moves as it is, and a live preview,
 * which a Site of several machines doesn't run, holds nothing up.
 */
export async function quiet(projectId: string, stopped: boolean): Promise<Quiet> {
  const { session } = going(projectId)
  const [runsGoing, all, workflows, allWorkflows, back, previews] = await Promise.all([
    prisma.agentRun.count({ where: going(projectId) }),
    prisma.agentRun.count({ where: { session } }),
    prisma.executorRun.count({ where: unfinished(projectId) }),
    prisma.executorRun.count({ where: ofProject(projectId) }),
    prisma.branchCopy.count({ where: { ...ofProject(projectId), backPending: true } }),
    prisma.livePreview.count({ where: { live: true, OR: [{ projectId }, ofProject(projectId)] } }),
  ])
  const runs = `${all} ${allWorkflows}`
  const by: WaitsFor | null = runsGoing ? 'run' : workflows ? 'workflow' : stopped ? null : previews ? 'preview' : back ? 'branch' : null
  if (by) return { busy: true, by, runs }
  try {
    // Refused until a run that ended has brought its branch back, or tried to.
    await agentContainerManager.removeContainersFor(ofProject(projectId))
  } catch (err) {
    logger.info(`Project ${projectId} is still at work: ${err instanceof Error ? err.message : String(err)}`)
    return { busy: true, runs }
  }
  if (back) await branchesAtRest(projectId)
  const { api, site } = hereInCluster()!
  await dropPlace(api, `project:${projectId}`, site.machine)
  return { busy: false, runs }
}

/** Once what Git still does in its repositories has ended. */
async function branchesAtRest(projectId: string): Promise<void> {
  const { inTurn } = await import('../branches/branchCalls')
  for (const { workspaceId } of await prisma.branchCopy.findMany({ where: { ...ofProject(projectId), backPending: true }, select: { workspaceId: true } })) await inTurn(workspaceId, async () => {})
}

/** Stops its runs and workflows at once. What an agent has written stays; a workflow's changes are written only at its end. */
export async function stopWork(projectId: string): Promise<void> {
  const { agentEngine } = await import('../../agents/runtime/AgentEngine')
  const { reachGatePause } = await import('../../agents/runtime/toolGateRuns')
  const { stopRun } = await import('../../executor/run')
  const runs = await prisma.agentRun.findMany({ where: going(projectId), select: { id: true, status: true } })
  // Those that wait first, so that none starts when the one before it ends.
  for (const { id } of [...runs.filter(r => r.status === 'PENDING'), ...runs.filter(r => r.status !== 'PENDING')]) {
    await agentEngine.cancelRun(id, 'paused', PAUSED_BY)
    reachGatePause(id)
  }
  for (const { id } of await prisma.executorRun.findMany({ where: unfinished(projectId), select: { id: true } })) await stopRun({ runId: id, reason: 'stopped' })
}
