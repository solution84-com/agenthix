/** What a run's launch has made so far, which its end gives back however far it came (runCleanup.ts). */
import type { prisma } from '#db'
import type { CodeWorkRun } from '../../server/branches/codeWorkRun'
import type { Away } from '../cluster/lostMachines'
import type { CapabilityHolder } from './capabilityRenewal'
import type { ContainerCounters } from './runResourceCause'
import type { SubscriptionMembership } from './subscriptionLogins'

/** Mutated in place as soon as each value exists — see runLaunch.ts's own doc comment. */
export interface RunLaunchSink {
  run: Awaited<ReturnType<typeof prisma.agentRun.findUnique>>
  containerName: string | null
  /** Kubernetes' own id for the container, on a cluster: one started again has the same name. Set with the name. */
  pod: string | null
  runToken: string | null
  /** Set for a run given a subscription hq granted: the run is counted into
   *  that login's copies on this site, which are kept in step and reported
   *  back against the grant (subscriptionLogins.ts) — for a person's, a
   *  project's or the organisation's login alike. */
  subscription: SubscriptionMembership | null
  /** The runner's Claude home, as this process sees it. Assigning it counts the
   *  run into the home (runCleanup.ts's `createRunLaunchSink`), and the run's
   *  credential leaves the home when the last run counted there ends — the
   *  document would otherwise outlive the authority that granted it. Null only
   *  before the launch reached the point of resolving one. */
  claudeHome: string | null
  /** The container's resource counters as the run started, for a failure to be put down to memory or processes
   *  (runResourceCause.ts). Read without waiting; null before the container is ready. */
  resourceBaseline: Promise<ContainerCounters | null> | null
  /** The run's pinned memory file, which `releaseRunResources` removes when the run ends (pinnedMemoryFiles.ts). */
  pinnedMemory?: { staging: string; sessionId: string } | null
  /** The runner's run staging as this process sees it, which holds the conversation's staged skills. */
  runStaging?: string | null
  /** The run whose scratch folder this launch registered, which `releaseRunResources` removes (artefacts/runScratch.ts). */
  scratchRunId?: string | null
  /** A run on a branch's copy: swept while it goes, and its branch brought back at its end (codeWorkRun.ts). */
  codeWork?: CodeWorkRun | null
  /** The watch on its machine, for a run away from its home (cluster/lostMachines.ts). */
  away?: Away | null
  capability?: CapabilityHolder
}
