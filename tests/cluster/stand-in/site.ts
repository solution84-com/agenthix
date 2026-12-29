/**
 * A stand-in Site, which runs as the Site's own pod does: the Site's own code for a run on a branch, with rows in a
 * file and no hq and no model. `serve` answers one request after another on a socket; `ask <json>` sends one.
 */
import { gitInit } from '../../../site/src/server/branches/mainWorkMethods'
import { branchCreate } from '../../../site/src/server/branches/branchWorkMethods'
import { bringBackPending, codeWorkIsOn, endCodeWork, resolveCodeWork, startCodeWork, type CodeWorkRun } from '../../../site/src/server/branches/codeWorkRun'
import { agentContainerManager } from '../../../site/src/agents/runtime/AgentContainerManager'
import { prepareAgentContainer, resolveContainerKey } from '../../../site/src/agents/runtime/containerPrep'
import { containers, lostMachines } from '../../../site/src/agents/runtime/containers'
import { hereInCluster } from '../../../site/src/agents/cluster/here'
import { serveWhatRuns } from '../../../site/src/agents/cluster/served'
import { machineOf } from '../../../site/src/agents/cluster/startAgent'
import { sweepCluster } from '../../../site/src/agents/cluster/sweep'
import { prisma } from './db'
import { told } from './hq'
import { answers, askOne } from './socket'

export const BRANCH = 'add-login-page'
const SWEEP_MS = 5_000
const workspace = { ownerType: 'project' as const, ownerId: 'p1', workspaceId: 'w1' }
const place = { ownerType: 'project' as const, ownerId: 'p1', workspaceId: 'w1', taskId: null } as unknown as Parameters<typeof resolveContainerKey>[0]
const author = { name: 'Kernel', email: 'kernel@agents.example' }
const runs = new Map<string, { run: CodeWorkRun | null; name: string }>()
/** A command left open in a run, as its harness's is: how it ended, and whether its machine was lost. */
const held = new Map<string, { ended: string; endedMs: number; lost: boolean } | null>()

type Ask = { do: string; copyId?: string; run: string; user: string; script: string; name: string }

const does: Record<string, (ask: Ask) => Promise<unknown>> = {
  async boot() {
    const here = hereInCluster()!
    const swept = await sweepCluster(here.api, new Set(['project:p1']), here.site.machine)
    await serveWhatRuns(here.api, here.site)
    return { swept, home: await bringBackPending() }
  },
  async branch({ copyId = '' }) {
    if (!(await prisma.branchCopy.findMany()).length) await gitInit({ workspace, author })
    await branchCreate({ workspace, copyId, branch: `${BRANCH}-${copyId.slice(0, 4)}` })
    return {}
  },
  /** With no `copyId`, a run on the project's own files. */
  async start({ run: id, copyId, user }) {
    const from = Date.now()
    const { api } = hereInCluster()!
    const run = copyId ? await resolveCodeWork(id, { workspace, copyId, branch: `${BRANCH}-${copyId.slice(0, 4)}`, main: 'main', behindMain: 0, otherBranches: [], author, onBehalfOf: null }, workspace) : null
    const key = resolveContainerKey(place, { bypassed: true, allowedTools: [], neverTools: [] } as never, { kind: 'person', userId: user } as never)
    const waited: boolean[] = []
    if (run) await startCodeWork(run, SWEEP_MS)
    try {
      const made = await prepareAgentContainer(
        { handle: 'coder', runtime: 'no-model' }, { id: `s-${id}`, sessionType: 'task', userId: null }, null, place,
        { mounts: { ownerSlugs: {} }, credential: null } as never, key, copyId ? { copyId } : null,
        { onWaitForRoom: w => { waited.push(w) }, stillWanted: async () => true, onlyOn: run?.heldOn ?? undefined },
      )
      const { containerName: name, primaryContainerPath: folder } = made!
      const machine = await machineOf(api, name)
      if (run) codeWorkIsOn(run, machine)
      agentContainerManager.markRunStart(name)
      runs.set(id, { run, name })
      return { machine, name, folder, waited, startedMs: Date.now() - from }
    } catch (err) {
      if (run) await endCodeWork(run)
      throw err
    }
  },
  async sh({ run, script }) {
    return (await containers().run(runs.get(run)!.name, ['sh', '-c', script], { timeoutMs: 60_000 })).stdout.trim()
  },
  async shIn({ name, script }) {
    return (await containers().run(name, ['sh', '-c', script], { timeoutMs: 60_000 })).stdout.trim()
  },
  async hold({ run: id }) {
    const { name } = runs.get(id)!
    const { api } = hereInCluster()!
    const away = await lostMachines(api).watch(name, await machineOf(api, name))
    const from = Date.now()
    held.set(id, null)
    const child = containers().open(name, ['sleep', '100000'])
    child.once('error', async err => {
      const endedMs = Date.now() - from
      held.set(id, { ended: err.message, endedMs, lost: await away.lost() })
      away.stop()
    })
    await new Promise(r => child.once('spawn', r))
    return {}
  },
  async held({ run }) {
    return { how: held.get(run) }
  },
  async end({ run: id }) {
    const from = Date.now()
    const { run, name } = runs.get(id)!
    if (run) await endCodeWork(run)
    agentContainerManager.markRunEnd(name)
    runs.delete(id)
    return { endedMs: Date.now() - from }
  },
  /** As an idle container is removed. */
  async remove({ name }) {
    return { ended: await containers().remove(name, 30_000) }
  },
  async state() {
    return { copies: await prisma.branchCopy.findMany(), told }
  },
}

if (process.argv[2] === 'serve') answers(does)
else askOne(process.argv[3]!)
