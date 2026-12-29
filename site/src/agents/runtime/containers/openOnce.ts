/**
 * One container that runs one command and is gone when it ends: a workflow step, its run's egress proxy, the commit
 * helper, the Claude sign-in and the Landlock check. What is asked says what is wanted, never how a runtime is told.
 *
 * Hardening is not asked for, since none may do without it: no capability, no new privileges, a read-only root, IPv6
 * off, no output kept and an init. Two have less today, which `dockerOnceArgs.ts` lists.
 */
import type { ChildProcess } from 'node:child_process'
import { hereInCluster } from '../../cluster/here'
import { clusterOnce } from '../../cluster/openOnce'
import { Logger } from '../../../server/utils/logger'
import { ensureAgentNetwork, releaseAgentNetwork } from '../containerNetwork'
import { dockerOnce } from './dockerOnce'

/** What it is for, which is also the service its label names. */
export type OnceKind = 'executor' | 'egress-proxy' | 'commit-helper' | 'claude-login' | 'landlock-check'

export type OnceNetwork =
  | { kind: 'none' }
  /** One of its own with a way out, as an agent's. `outsideNetwork` makes it first. */
  | { kind: 'outside' }
  /** Only its run's proxy, at `proxy`, which is also its name server. */
  | { kind: 'proxied'; network: string; proxy: string }
  /** The proxy itself: at `address` on its run's network, and on `wayOut`. It may listen on every port. */
  | { kind: 'proxy'; network: string; address: string; wayOut: string; nameServers?: string[] }

export type OnceFolder = { source: string; target: string; readOnly: boolean }

/** A folder in memory. `programs`: files in it may be run. `owner`: the one user it is for, or everyone's. */
export type OnceMemoryFolder = { target: string; bytes: number; programs: boolean; owner: number | 'everyone' }

export type OnceAsk = {
  kind: OnceKind
  name: string
  /** Its own labels. Those of this install and of its kind are added. */
  labels?: Record<string, string>
  image: string
  command: readonly string[]
  /** False: the command is given no input at all. */
  input?: false
  /** User and group. Left out: the image's own. */
  user?: number
  folder?: string
  folders?: OnceFolder[]
  memoryFolders?: OnceMemoryFolder[]
  limits: { memoryBytes?: number; processes?: number; cpus?: number }
  /** Plain settings, which may be on a command line. */
  env?: Record<string, string>
  /** Values that are never on a command line. */
  hiddenEnv?: Record<string, string>
  network: OnceNetwork
}

export type OpenOnce = (ask: OnceAsk) => ChildProcess

const logger = new Logger('containers')
let opener: OpenOnce | undefined

/**
 * Starts it and gives its three streams. `error`: it could not be started. The step and the proxy are left for their
 * caller to remove (`containers().remove`), which a run waits for; the others go by themselves.
 */
export const openOnce: OpenOnce = ask => {
  const here = hereInCluster()
  opener ??= here ? clusterOnce(here.api, here.site, err => logger.warn(`[container] one that ended was not all removed: ${String(err)}`)) : dockerOnce()
  return opener(ask)
}

/**
 * The network of an `outside` container: made before it is opened, so that its own time limit counts none of that, and
 * let go of once it has ended. On a cluster its rules come and go with it.
 */
export const outsideNetwork = {
  ensure: async (name: string): Promise<void> => { if (!hereInCluster()) await ensureAgentNetwork(name) },
  release: (name: string): void => { if (!hereInCluster()) releaseAgentNetwork(name) },
}
