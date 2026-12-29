/**
 * What the rules need to know about this machine (host-management spec §8, plan 2.14): whether the host service
 * shares the machine's network, so its firewall is the machine's; and, where Docker has a virtual machine of its own,
 * the address of the computer it runs on. There the containers run in a virtual machine: the input hook covers the virtual
 * machine's own ports, but the computer's are reached through `host.docker.internal`, which leaves it.
 */
import dns from 'node:dns/promises'
import fs from 'node:fs'
import os from 'node:os'
import { LIVE_PREVIEW_PART_BITS, livePreviewPartOf } from '@agenthix/core'
import type { DockerSystem } from '../docker/landlockProbe'
import { isIpv4, parseRange, tableFor } from './rules'
import type { RuleSource } from './protections'

/** The names Docker Desktop, OrbStack and Lima (Colima's and Rancher Desktop's virtual machine) give the computer they run on. */
export const COMPUTER_NAMES = ['host.docker.internal', 'gateway.docker.internal', 'host.orb.internal', 'host.lima.internal']

export type MachineFacts = {
  /** The machine's network interfaces, by name. */
  interfaces: () => string[]
  /** The kernel's release, which names Docker Desktop's virtual machine. */
  kernel: () => string
  /** What Docker says of the machine it runs on. */
  system?: () => Promise<DockerSystem | null>
  lookup: (name: string) => Promise<string[]>
}

export const realMachine: MachineFacts = {
  interfaces: () => {
    try {
      return fs.readdirSync('/sys/class/net')
    } catch {
      return Object.keys(os.networkInterfaces())
    }
  },
  kernel: () => os.release(),
  lookup: name => dns.lookup(name, { all: true, family: 4 }).then(r => r.map(a => a.address), () => []),
}

/** Docker's own bridges are in the machine's network and in no container's. */
export function sharesMachineNetwork(interfaces: string[]): boolean {
  return interfaces.some(i => i === 'docker0' || i.startsWith('br-'))
}

export function isDockerDesktop(kernel: string): boolean {
  return /linuxkit/i.test(kernel)
}

/**
 * Docker runs in a virtual machine made for it on somebody's computer, such as a Mac: Docker Desktop's, OrbStack's,
 * Colima's or Rancher Desktop's. There the site runs in Docker, as ADR-0244 says. A Linux machine a person made, virtual or not, is none of them.
 */
export function isDockersOwnMachine(system: DockerSystem | null): boolean {
  if (!system) return false
  return isDockerDesktop(system.kernel) || /^(Docker Desktop|OrbStack)$/i.test(system.operatingSystem) || /^(colima(-.+)?|lima-rancher-desktop)$/i.test(system.name)
}

/**
 * `agentRange`: the installation's recorded agent slice, read at every check; null while it has none (no site here),
 * and then there are no rules to write.
 */
/**
 * The live-preview part of the agents' range: its upper /LIVE_PREVIEW_PART_BITS, only when the range is larger, as the
 * site reckons it (`containerNetwork.ts`), so the two agree on where live previews are. Null where there is none.
 */
export function livePreviewPart(range: string): { addr: string; len: number } | null {
  const r = parseRange(range)
  if (r.len >= LIVE_PREVIEW_PART_BITS) return null
  const part = livePreviewPartOf(range)
  return part ? parseRange(part) : null
}

/**
 * `publicAddresses`: the public addresses HQ said it sees this machine from, as recorded; none until one is, when
 * `public-address` is not written.
 */
export function machineRules(
  namespace: string, agentRange: () => string | null, facts: MachineFacts = realMachine, publicAddresses: () => string[] = () => [],
): RuleSource {
  return async () => {
    const range = agentRange()
    if (range === null) return null
    if (!sharesMachineNetwork(facts.interfaces())) {
      return {
        problem: "The host service does not share this machine's network, so its firewall rules would not reach the agents. " +
          'Start its container with --network host, as the guide\'s command does.',
      }
    }
    const found = new Set<string>()
    for (const name of COMPUTER_NAMES) for (const a of await facts.lookup(name)) if (isIpv4(a) && !a.startsWith('127.')) found.add(a)
    if (found.size === 0 && (isDockerDesktop(facts.kernel()) || isDockersOwnMachine(await facts.system?.() ?? null))) {
      return {
        problem: 'The host service could not find the address of the computer Docker runs on, ' +
          'so agents could reach it. Restart Docker, then the host service.',
      }
    }
    const part = livePreviewPart(range)
    return {
      table: tableFor(namespace), range: parseRange(range), machineAddresses: [...found].sort(),
      ...(part ? { livePreview: { part, publicAddresses: publicAddresses().filter(isIpv4) } } : {}),
    }
  }
}
