/**
 * The cluster's firewall on this machine, applied and kept as the agent protections are (protections/protections.ts):
 * at start and every minute, put back when anything changed it. While it can't be, no agent starts.
 *
 * Nor does one before K3s has written the network policies' own rules on this machine: after each start of the machine
 * its pods have a network a moment earlier.
 */
import fs from 'node:fs'
import { networkInterfaces } from 'node:os'
import type { Firewall } from '../protections/firewall'
import { clusterFirewallScript, clusterTableFor } from './firewall'
import { POD_BRIDGE } from './k3s'

/** The chain every pod's traffic passes once K3s applies network policies here. */
const POLICIES = 'KUBE-ROUTER-FORWARD'
const LOOKS = 10
const BETWEEN_LOOKS_MS = 2_000

/** What only the machine says. `legacy`: its iptables keeps rules where nft doesn't see them. */
export type PodNetwork = { up(): boolean; legacy(): boolean; pause(ms: number): Promise<void> }
const real: PodNetwork = {
  up: () => !!networkInterfaces()[POD_BRIDGE],
  legacy: () => { try { return /^filter$/m.test(fs.readFileSync('/proc/net/ip_tables_names', 'utf8')) } catch { return false } },
  pause: ms => new Promise((resolve) => { setTimeout(resolve, ms) }),
}

/** The rules as nft lists them, without what changes by itself: the handles it numbers them with. */
const rulesOf = (listed: string): string => {
  try {
    const { nftables } = JSON.parse(listed) as { nftables: Record<string, unknown>[] }
    return JSON.stringify(nftables.filter(o => !('metainfo' in o)), (k, v: unknown) => (k === 'handle' ? undefined : v))
  } catch {
    return ''
  }
}

export class ClusterFirewallKeeper {
  private applied = { script: '', rules: '' }

  constructor(
    private readonly firewall: Firewall,
    private readonly namespace: string,
    /** The addresses of the Site's machines; null where no cluster is. */
    private readonly machines: () => string[] | null,
    private readonly pods: PodNetwork = real,
  ) {}

  /** Null when the rules hold, or none are needed; else why not. */
  async check(): Promise<string | null> {
    const machines = this.machines()
    if (!machines) return null
    const script = clusterFirewallScript({ namespace: this.namespace, machines })
    const list = async () => {
      const r = await this.firewall.list(clusterTableFor(this.namespace))
      return r.code === 0 ? rulesOf(r.stdout) : ''
    }
    if (this.applied.script === script && this.applied.rules && await list() === this.applied.rules) return this.policies()
    const r = await this.firewall.apply(script)
    if (r.code !== 0) return `The rules that keep the Site's cluster off this machine could not be applied: ${(r.stderr || r.stdout).trim().split('\n').pop()?.slice(0, 200)}`
    this.applied = { script, rules: await list() }
    return this.applied.rules ? this.policies() : "The rules that keep the Site's cluster off this machine were applied, but do not hold."
  }

  private async policies(): Promise<string | null> {
    for (let look = 1; ; look++) {
      if (!this.pods.up() || this.pods.legacy() || await this.firewall.hasIptablesChain(POLICIES)) return null
      if (look === LOOKS) return "K3s has not applied the Site's network policies on this machine yet. They are looked for again every minute."
      await this.pods.pause(BETWEEN_LOOKS_MS)
    }
  }
}
