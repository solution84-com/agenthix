/**
 * The guards the isolation rules rest on, and how to leave one out. A test that refuses something carries the guard it
 * proves in its title, and `prove.mjs` runs each file once more with that guard left out: every test that carries it
 * must then fail, so no test passes because its target was never there or could never be reached.
 */
import { test } from 'vitest'
import { PRIORITIES } from '@agenthix/core'
import { clusterFirewallScript, clusterTableFor } from '../../../host/src/cluster/firewall'
import { kubectl, machines, must, run } from './cluster'

export type Guard =
  | 'network-policy' | 'firewall' | 'pod-security' | 'process-limit' | 'signing-check' | 'kube-proxy-settings' | 'landlock' | 'kernel-check' | 'open-folder-walk'
  | 'site-rules' | 'kept-claim' | 'read-only-mount' | 'kept-modes'
  | 'step-by-exec' | 'values-on-input'
  | 'kept-passes'
  | 'served-list'
  | 'one-process-killed'
  | 'installation-networks'
  | 'no-preemption' | 'disk-settings'

const leftOut = process.env.CLUSTER_WITHOUT ?? ''

export const without = (guard: Guard): boolean => leftOut === guard

/** A test of what a guard refuses. */
export const refuses = (guard: Guard, name: string, fn: () => void | Promise<void>, withinMs?: number) => test(`${name} [${guard}]`, fn, withinMs)

const NAMESPACE = 'cluster-test'

/** The machines' firewall, on or off on every machine. Off is how a file proves another guard holds by itself. */
export function firewall(on: boolean): void {
  const table = clusterTableFor(NAMESPACE)
  for (const m of machines) {
    if (on && !without('firewall')) {
      must(run(m, 'nft -f -', clusterFirewallScript({ namespace: NAMESPACE, machines: machines.map(x => x.address) })), `No firewall on ${m.name}`)
    } else {
      must(run(m, `nft delete table inet ${table} 2>/dev/null || true`), `The firewall stayed on ${m.name}`)
    }
  }
}

/** Manifests without their network policies, when that guard is left out. */
export const policies = (items: object[]): object[] =>
  without('network-policy') ? items.filter(i => (i as { kind?: string }).kind !== 'NetworkPolicy') : items

/** What the host service's rules for the Site (siteRules.ts) put in the cluster. */
export function removeSiteRules(): void {
  const names = ['volumes', 'site-namespaces', 'site-pods', 'site-objects'].map(n => `agenthix-${n}`)
  for (const kind of ['validatingadmissionpolicybinding', 'validatingadmissionpolicy']) kubectl(['delete', kind, ...names, '--ignore-not-found'])
  kubectl(['delete', 'priorityclass', ...Object.values(PRIORITIES), '--ignore-not-found'])
}
