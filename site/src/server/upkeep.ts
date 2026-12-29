// What every process of the site does at its boot and from then on, whichever machine's projects it works for
// (homes/homes.ts): leftovers of an earlier run removed, idle containers taken down, the host service's figures read.
import { listStorageBoundaries } from './storage/storageBoundaries'
import { bringBackPending } from './branches/codeWorkRun'
import { sweepExecutorLeftovers } from '../executor/runCleanup'
import { sweepExpiredRunTokens } from './runtime/runTokens'
import { hqConnectionManager } from './hq/hqConnection'
import { hostFigures } from './host/hostFigures'
import { Logger } from './utils/logger'

const logger = new Logger('startup')

export async function clearWorkflowLeftovers(): Promise<void> {
  try {
    const left = await sweepExecutorLeftovers()
    if (left.runs + left.containers + left.folders > 0) {
      logger.info(`Cleaned up after workflow runs: ${left.runs} unfinished, ${left.containers} container(s), ${left.folders} folder(s).`)
    }
  } catch (err) {
    logger.warn(`Could not clean up after earlier workflow runs: ${err instanceof Error ? err.message : String(err)}`)
  }
}

export async function followHostFigures(): Promise<void> {
  if (!hostFigures.managed) return
  await hostFigures.refresh()
  hostFigures.start()
}

/** Once per process, when hq can first hear of it. */
export function bringBackOnceOpen(): void {
  let broughtBack = false
  hqConnectionManager.onOpen(() => {
    if (broughtBack) return
    broughtBack = true
    void bringBackPending().catch(() => 0)
  })
}

export async function startContainerUpkeep(): Promise<void> {
  // ADR-0057: a container belongs to a storage location, so what makes one an
  // orphan at boot is that its location is gone — not that an agent is.
  const activeBoundaries = await listStorageBoundaries()
  const { agentContainerManager } = await import('../agents/runtime/AgentContainerManager')
  const { positiveNumberEnv } = await import('../agents/runtime/containerLimits')
  const { hereInCluster } = await import('../agents/cluster/here')
  const here = hereInCluster()
  if (here) {
    const { sweepCluster } = await import('../agents/cluster/sweep')
    const left = await sweepCluster(here.api, activeBoundaries, here.site.machine).catch(err => { logger.warn(`What was left on the cluster could not be removed: ${String(err)}`); return 0 })
    if (left > 0) logger.info(`Removed ${left} leftover namespace(s).`)
    const { serveWhatRuns } = await import('../agents/cluster/served')
    const serve = () => serveWhatRuns(here.api, here.site).catch(err => logger.warn(`What the Site's other machines are served may not be what runs there: ${String(err)}`))
    await serve()
    // Again for a container that ended without the site removing it.
    setInterval(() => { void serve() }, 60_000).unref()
  }
  const removed = await agentContainerManager.removeOrphans(activeBoundaries)
  if (removed > 0) {
    logger.info(`Removed ${removed} orphaned agent container(s).`)
  }

  // ADR-0066: a network is created alongside its container but swept
  // separately (containerNetwork.ts's own doc comment) — catch up here on
  // whatever a crash left behind, the same way the orphan sweep above does
  // for containers.
  const { sweepAgentNetworks } = await import('../agents/runtime/containerNetwork')
  const networks = here ? 0 : await sweepAgentNetworks().catch(() => 0)
  if (networks > 0) logger.info(`Removed ${networks} leftover agent network(s).`)

  // ADR-0049: idle teardown is mandatory, not an optimisation — same
  // semantics as hq's setup.ts, including the NaN guard: an unparsable
  // AGENT_CONTAINER_IDLE_MINUTES must fall back to the default, not
  // propagate — a NaN comparison in sweepIdle's window check would otherwise
  // invert the policy and remove everything past the 60s grace floor instead
  // of respecting a 30min default. Read through the shared container-knob
  // reader (containerLimits.ts) rather than an inline copy of it: this was
  // the rule's first home, and a second implementation of it is how one knob
  // keeps the guard while the next quietly loses it.
  // Whether this kernel can contain an agent's commands (Landlock ABI 6):
  // asked now, in the background so boot does not wait on a first image
  // start, and asked again before the first agent command if this could not.
  const { checkLandlockAtStartup } = await import('../agents/runtime/landlockCheck')
  void checkLandlockAtStartup()

  // Live previews, which run on Docker alone (live preview spec sections 4 and 6): the guard runs from here, and what a restart left of any
  // live preview is put right before hq can ask for one.
  const { startLivePreviews } = await import('./livePreviews/livePreviewService')
  if (!here) await startLivePreviews().catch(err => logger.error(`Live previews could not start on this site: ${err instanceof Error ? err.message : String(err)}`))

  const idleMinutes = positiveNumberEnv('AGENT_CONTAINER_IDLE_MINUTES', 30)
  // Networks swept after containers: a container removed by this same tick
  // must not be counted as still using its network by the sweep that follows.
  setInterval(() => {
    agentContainerManager.sweepIdle(idleMinutes * 60_000)
      .then(() => (here ? 0 : sweepAgentNetworks()))
      .catch(() => {})
  }, 60_000).unref()
}

// Run-token registry hygiene (runTokens.ts's own doc comment: lazy eviction
// on read already covers the common case; this only reclaims memory for a
// token whose run crashed hard enough that nothing ever resolves it again).
  export function startTokenUpkeep(): void {
  setInterval(() => {
    const swept = sweepExpiredRunTokens()
    if (swept > 0) logger.info(`Swept ${swept} expired run token(s).`)
  }, 5 * 60_000).unref()
}
