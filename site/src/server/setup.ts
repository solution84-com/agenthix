// Server bootstrap for the execution site.
//
// The runtime has arrived (phase 5d-2): registration + the outbound
// HQ connection are joined here by everything a running agent execution
// layer needs at boot — container-isolation env validation, the orphan
// container sweep, idle container teardown, a crash-recovery sweep over
// site's own AgentRun (buffered and flushed once the channel opens, since
// the sweep can run before hq is reachable), setting aside memory superseded
// by ADR-0058, the control socket the agenthix-site command drives, and a
// hygiene sweep over expired run tokens. Everything here is
// scoped to what SITE now owns; hq's mirrored sweeps (its own crash recovery, its own
// container sweeps) live in hq/src/server/setup.ts and are unaffected by
// this file until phase 5d-2's cutover.
import { connectFromPairingSecretIfConfigured } from './registration/pairing'
import { addressFollower } from './hq/addressFollow'
import { hqConnectionManager } from './hq/hqConnection'
import { ensureSiteConfig } from './siteConfig'
import { isDemoMode, isUpgradeTrial } from '@agenthix/core'
import { seedDemoSite } from '../demo/seed/run'
import { setContainerSiteId } from '../agents/runtime/containerLabels'
import { runCrashRecoverySweep, flushBootSweepBuffer } from './runtime/bootSweep'
import { setAfterPackageStored } from '../packages/packageMethods'
import { schedulePackageEviction } from '../packages/packageEvictionScheduler'
import { sweepIncomingDir } from '../packages/packageCache'
import { startKnowledgePruning } from './knowledge/pruning'
import { usageOutbox } from './modelRelay/usageOutbox'
import { startControlSocket } from './control/controlSocket'
import { validateEnv } from './validateEnv'
import { startOnTrial } from './trial'
import { startHomeLinks } from './homes/startHomeLinks'
import { bringBackOnceOpen, clearWorkflowLeftovers, followHostFigures, startContainerUpkeep, startTokenUpkeep } from './upkeep'
import { clearSignInScratch } from './login/claudeLogin'
import { siteInDemoMode } from '../demo/runtime/noContainers'
import { Logger } from './utils/logger'

const logger = new Logger('startup')

/**
 * Everything the site does before it listens. Gives what connects it to hq, which is called once it listens: hq may send
 * work the moment the line is open, and that work calls the site.
 */
export async function setupServer(): Promise<() => Promise<void>> {
  const problems = validateEnv()
  if (problems.length > 0) {
    logger.error(`Missing required env vars:\n${problems.join('\n')}`)
    process.exit(1)
  }

  // Before anything else: registration needs this installation's siteId, and
  // nothing else creates it.
  const { siteId } = await ensureSiteConfig()
  setContainerSiteId(siteId)
  if (isUpgradeTrial(process.env)) {
    await startControlSocket()
    await startOnTrial()
    return async () => {}
  }
  await startHomeLinks(siteId)

  // In demo mode, a site with no sessions seeds its part of the sample organisation (adr-0186). It needs nothing
  // from hq (the ids come from the data), so it goes before the site connects; a demo that cannot be seeded is not served.
  if (isDemoMode(process.env)) {
    try {
      await seedDemoSite(siteId)
    } catch (err) {
      logger.error(`The demo's sample organisation was not seeded: ${err instanceof Error ? err.message : String(err)}`)
      process.exit(1)
    }
  }

  // The site's command reaches it here (ADR-0065); started before registration
  // from the environment so a failed one can be retried by hand at once.
  try {
    await startControlSocket()
  } catch (err) {
    logger.error(`${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  }

  // Registered before anything that could possibly open the channel — fires
  // on every open for the life of the process (hqConnection.ts's onOpen),
  // including this boot's very first one.
  hqConnectionManager.onOpen(flushBootSweepBuffer)

  // Crash-recovery sweep A over site's own AgentRun (SC-342) — buffered, and
  // deliberately run BEFORE connectFromPairingSecretIfConfigured() below (spec review):
  // a FRESH registration fires an unawaited `hqConnectionManager.restart()`
  // (registrationService.ts) that can open the socket before this sweep ever
  // gets to populate the buffer. If that race lands the other way, the
  // buffered frames sit waiting for a LATER reconnect that may never come,
  // instead of flushing on this boot's own first open.
  const { swept } = await runCrashRecoverySweep()
  if (swept > 0) logger.info(`Cleaned up ${swept} orphaned run(s) — buffered for hq.`)

  // Workflow runs a crash left behind (workflows spec part 2): recorded as failed, and their step containers,
  // networks, folders and snapshots removed, before this boot can start a run. hq reads the outcome with workflow.get.
  // The demo has no Docker socket and runs no workflow, so there is nothing to sweep.
  if (!siteInDemoMode()) await clearWorkflowLeftovers()

  // Sign-ins a crash cut short: their folders may still hold a person's tokens.
  await clearSignInScratch().catch(err =>
    logger.warn(`Could not clear sign-ins left by an earlier run: ${err instanceof Error ? err.message : String(err)}`))

  // Package cache hygiene: nothing can
  // legitimately still be mid-put before this boot has even opened a channel,
  // so every leftover `.incoming/<uuid>` from a crash mid-put is cleared
  // unconditionally here.
  await sweepIncomingDir(0)

  // Eviction registers here (Task 12); nothing runs until a packages.put
  // completes and fires this hook.
  setAfterPackageStored(schedulePackageEviction)

  // The host service's ceilings and protections (host-management spec §8), read
  // before the first health report and the first run, and every 30 s after.
  // Without HOST_FIGURES_SOCKET no host service runs this site, and this does nothing.
  await followHostFigures()

  // Branches whose copies had commits not yet back when the site stopped (live preview spec, *Commits, and the
  // branch coming back*): brought back once hq is reachable, so it hears that they moved. Once per process.
  bringBackOnceOpen()

  // Package cache hygiene: periodic eviction + `.incoming` sweep. Every site
  // holds a package cache regardless of whether it also runs containers, so
  // this interval is registered unconditionally — never inside the
  // AGENT_CONTAINER_ISOLATION branch below, so it runs exactly once
  // regardless of that setting.
  setInterval(() => {
    schedulePackageEviction()
    // Same sweep as at boot above, but bounded
    // to entries over an hour old here — a put still streaming in is never
    // removed out from under it.
    sweepIncomingDir().catch(() => {})
  }, 60_000).unref()

  // Kept versions of knowledge pages: pruned once a day (knowledge spec, *Versions and pruning*).
  startKnowledgePruning()

  // The demo starts no container, so none of this (every line of it asks Docker) runs.
  if (process.env.AGENT_CONTAINER_ISOLATION === 'true' && !siteInDemoMode()) await startContainerUpkeep()

  startTokenUpkeep()

  // Usage reports an earlier run of the site left waiting for hq go out now (usageOutbox.ts).
  usageOutbox().start()

  return connectToHq
}

async function connectToHq(): Promise<void> {
  // hq's own site is paired by a shared secret and needs no registration.
  await connectFromPairingSecretIfConfigured()
  // A move of hq that a restart interrupted: carry on checking the new address (host-management spec §13).
  await addressFollower.resume()
  // No-op until a credential exists; otherwise dials hq's control channel and
  // reconnects with backoff.
  await hqConnectionManager.start()
}
