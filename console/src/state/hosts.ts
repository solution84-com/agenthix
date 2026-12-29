/**
 * The machines this Fleet Console manages: each host service's identity, pinned when a fleet admin confirmed its
 * fingerprint (spec §6). An envelope is accepted only from a pinned identity and sealed only to one, so this file is
 * the console's whole idea of who is who; hq's list of hosts says only who is online.
 */
import { fingerprintOf, isHostIdentity } from '@agenthix/core/host-crypto'
import { isClusterNode, isFingerprint, isMembershipId, parseMachineAddresses, type HostIdentity, type SiteMembership } from '@agenthix/core'
import { DisconnectedMachines } from './disconnected'
import type { StateFolder } from './folder'
import { isPerson, isPressed, parseLeaving, parseLeftBehind, parseStaying, type Leaving, type LeftBehind, type Person, type Staying, type UnsavedComputer } from './removal'

const FILE = 'hosts.json'

export type PinnedHost = {
  fingerprint: string
  /** hq's id for the host service, from `join.accept`. */
  hostId: string
  identity: HostIdentity
  machineName: string
  /** The name of the site it carries, as a fleet admin gave it; empty while it carries none. */
  siteName: string
  /** The site's id in hq once `site.register` succeeded; null until then. */
  executionSiteId: string | null
  connectedAt: string
  /** The fleet admin who confirmed it; null when the machine admin joined hq's own machine at install. */
  connectedBy: string | null
  /** hq's own machine, joined at install: it carries hq and its default site. */
  hqMachine?: boolean
  /**
   * Whether the fleet admins are told when this machine stops answering (hosts/silence.ts); absent is yes. Asked when
   * it joins, changed on its page. Never asked of hq's machine, which is always told about.
   */
  notifyIfSilent?: boolean
  /** A further machine of a site: which one is its first, and its own name in the cluster. It carries no site itself. */
  memberOf?: SiteMembership
  /** It is to leave its site, or to stay after all; at most one of the two, until the site has said how it ended. */
  leaving?: Leaving
  staying?: Staying
  /** What its last site put on it is still there. */
  leftBehind?: LeftBehind
  /** The number of the last press about it, kept once that has ended. */
  pressed?: number
  /** Why it did not leave when it was last asked to. */
  couldNotLeave?: string
  /** The Computers it did not leave for, since their work could not be saved. */
  unsaved?: UnsavedComputer[]
  /** On a site's first machine: the addresses of all the site's machines, once another has joined. */
  machines?: string[]
  /** The fleet admin whose word last changed `machines`: who a machine that was away is told of it for. */
  machinesBy?: Person
  /** On a further machine: the addresses it was last told, so that one that missed a change is told again. */
  told?: string[]
}


/** Whether the fleet admins are told when this machine stops answering: always for hq's machine, which is HQ itself. */
export const notifiesIfSilent = (h: Pick<PinnedHost, 'hqMachine' | 'notifyIfSilent'>): boolean => h.hqMachine === true || h.notifyIfSilent !== false

/** The words for a machine in the record: its name, which is its site's too. Never "a site on a machine". */
export const listedAs = (h: Pick<PinnedHost, 'machineName'>): string => h.machineName

export class PinnedHosts {
  private hosts: PinnedHost[]
  /** Machines a fleet admin disconnected, still listed until removed from the list (spec §6). */
  readonly disconnected: DisconnectedMachines

  constructor(private readonly state: StateFolder) {
    this.hosts = PinnedHosts.read(state)
    this.disconnected = new DisconnectedMachines(state)
  }

  list(): PinnedHost[] {
    return [...this.hosts]
  }

  byFingerprint(fingerprint: string): PinnedHost | null {
    return this.hosts.find(h => h.fingerprint === fingerprint) ?? null
  }

  byHostId(hostId: string): PinnedHost | null {
    return this.hosts.find(h => h.hostId === hostId) ?? null
  }

  /** The identity a fingerprint names, only when it is a pinned host service. */
  identity(fingerprint: string): HostIdentity | null {
    const host = this.byFingerprint(fingerprint)
    return host && host.identity.role === 'host' ? host.identity : null
  }

  async pin(host: PinnedHost): Promise<void> {
    if (host.identity.role !== 'host' || (await fingerprintOf(host.identity)) !== host.fingerprint) {
      throw new Error('Only a host service is pinned, under its own fingerprint.')
    }
    // HQ restored onto this machine leaves the one it was on: one machine at a time carries it. The further machines of
    // its site are asked about at the new one from here on, or none could be taken out of it.
    const was = new Set(host.hqMachine ? this.hosts.filter(h => h.hqMachine && h.fingerprint !== host.fingerprint).map(h => h.fingerprint) : [])
    const others = this.hosts.filter(h => h.fingerprint !== host.fingerprint && h.hostId !== host.hostId).map(({ hqMachine, ...h }) => ({
      ...h, ...(hqMachine && !was.has(h.fingerprint) ? { hqMachine } : {}),
      ...(h.memberOf && was.has(h.memberOf.first) ? { memberOf: { ...h.memberOf, first: host.fingerprint } } : {}),
    }))
    this.hosts = [...others, host]
    this.save()
    this.disconnected.forget(host.fingerprint)
  }

  update(fingerprint: string, change: Partial<Pick<PinnedHost, 'executionSiteId' | 'siteName' | 'notifyIfSilent' | 'memberOf' | 'leaving' | 'staying' | 'pressed' | 'told' | 'couldNotLeave' | 'unsaved' | 'leftBehind' | 'machines' | 'machinesBy'>>): void {
    this.hosts = this.hosts.map(h => (h.fingerprint === fingerprint ? { ...h, ...change } : h))
    this.save()
  }

  /**
   * The machine that carries hq, from the Fleet Console's own record of the move of hq it carried out (move/moves.ts)
   * — never from what hq says. One machine at a time.
   */
  markHqMachine(fingerprint: string): void {
    if (!this.byFingerprint(fingerprint)) return
    this.hosts = this.hosts.map(({ hqMachine: _was, ...h }) => (h.fingerprint === fingerprint ? { ...h, hqMachine: true } : h))
    this.save()
  }

  /** Unpins: from now on its envelopes are refused and nothing is sealed to it. */
  remove(fingerprint: string): void {
    this.hosts = this.hosts.filter(h => h.fingerprint !== fingerprint)
    this.save()
  }

  private save(): void {
    this.state.writeJson([FILE], { hosts: this.hosts })
  }

  private static read(state: StateFolder): PinnedHost[] {
    const data = state.readJson(FILE) as { hosts?: unknown } | null
    if (!data) return []
    if (!Array.isArray(data.hosts)) throw new Error(`${state.path(FILE)} holds no list of hosts.`)
    return data.hosts.map(h => {
      if (!isPinnedHost(h)) throw new Error(`${state.path(FILE)} holds an entry that is not a pinned host.`)
      return h
    })
  }
}

function isPinnedHost(v: unknown): v is PinnedHost {
  if (!v || typeof v !== 'object') return false
  const h = v as Record<string, unknown>
  return isFingerprint(h.fingerprint) && typeof h.hostId === 'string' && isHostIdentity(h.identity) &&
    typeof h.machineName === 'string' && typeof h.siteName === 'string' &&
    (h.executionSiteId === null || typeof h.executionSiteId === 'string') &&
    typeof h.connectedAt === 'string' && (h.connectedBy === null || typeof h.connectedBy === 'string') &&
    (h.hqMachine === undefined || typeof h.hqMachine === 'boolean') &&
    (h.notifyIfSilent === undefined || typeof h.notifyIfSilent === 'boolean') &&
    (h.memberOf === undefined || isMembership(h.memberOf)) && (h.machines === undefined || parseMachineAddresses(h.machines) !== null) &&
    (h.machinesBy === undefined || isPerson(h.machinesBy)) && isRemoval(h)
}

/** Whether what a stored machine says of its leaving or staying is whole. */
export const isRemoval = (h: { leaving?: unknown; staying?: unknown; pressed?: unknown; told?: unknown; leftBehind?: unknown }): boolean =>
  (h.leftBehind === undefined || parseLeftBehind(h.leftBehind) !== null) &&
  (h.leaving === undefined || parseLeaving(h.leaving) !== null) && (h.staying === undefined || parseStaying(h.staying) !== null) &&
  (h.pressed === undefined || isPressed(h.pressed)) && (h.told === undefined || parseMachineAddresses(h.told) !== null)

export function isMembership(v: unknown): v is SiteMembership {
  const m = v as Partial<Record<keyof SiteMembership, unknown>> | null
  return isFingerprint(m?.first) && isMembershipId(m?.id) && (m?.node === null || isClusterNode(m?.node))
}
