/**
 * Adding a machine to a Site that runs on several, and taking one away (ADR-0240). The Fleet Console asks each step of
 * the machine it is for, and never holds what lets a machine in: the Site's first machine seals that to the new one's
 * identity, which the Fleet Console names in its signed request.
 */
import type { HomesPlan, MovingNow, OlderCopy } from '../cluster/files.js'
import type { HostEnvelope, HostIdentity } from './envelope.js'

/** What a machine is asked before anything on it is changed. Refused in words when it can be no Site's machine. */
export type ClusterMachineFacts = {
  /** Its processor type, as `uname -m` says it. */
  processor: string
  /** The IPv4 address it has on its network, which the Site's other machines must reach it on. */
  address: string
  /** Its host service's version: a Site's machines all run one. */
  version: string
  /** Projects' files left on it from when it was a Site's machine: under which name, and the projects' ids in hq. */
  keeps?: { machine: string; projects: string[] }
}

/** Sealed by the Site's first machine to the one joining, and never shown to hq or the Fleet Console. */
export type ClusterInvite = {
  /** The name the new machine has in the cluster. */
  node: string
  /** The id of this joining, which it keeps: it clears itself for no other. */
  membershipId: string
  /** Where the cluster's API answers. */
  server: string
  /** Lets in one kind of machine only, one that runs work, and for minutes. */
  token: string
  /** The Site's folder on its first machine, which is found at the same path on every one. */
  root: string
}

export type ClusterRequest =
  /** To the new machine: whether it can be a Site's, changing nothing. */
  | { op: 'cluster.check' }
  /** To the first machine: let this one in. */
  | { op: 'cluster.admit'; peerIdentity: HostIdentity; membershipId: string; machine: ClusterMachineFacts }
  /** To every machine of the Site: the addresses of all of them, which its firewall lets reach the cluster. */
  | { op: 'cluster.members'; machines: string[] }
  /** To the new machine: join, with what the first one sealed to it. */
  | { op: 'cluster.join'; peerIdentity: HostIdentity; invite: HostEnvelope; machines: string[] }
  /**
   * To the first machine: the new one is ready, so work may be placed on it. This and what follows name a further machine
   * by its membership, whose id the Fleet Console makes new each time a machine is let in. Its name in the cluster is another's once it is free.
   */
  | { op: 'cluster.welcome'; membershipId: string }
  /** To the first machine: the projects whose files are on this one, and the Computers that run there, by their ids in hq. */
  | { op: 'cluster.holds'; membershipId: string }
  /**
   * To the first machine: take this one out of the cluster. While it keeps a project's files, or runs work, it is only
   * made ready to leave, which may take hours; asked again, it says how far that is, until the machine is out.
   * One the Site doesn't know is out. `pressed` orders this and `cluster.keep`: a lower number than was seen is refused.
   * `loseComputers`: those a fleet admin chose to end with whatever they have not saved. Any other keeps it in.
   */
  | { op: 'cluster.remove'; membershipId: string; pressed: number; loseComputers?: string[] }
  /** To the first machine: this one stays after all. Answered as `cluster.remove` is when it is out already. */
  | { op: 'cluster.keep'; membershipId: string; pressed: number }
  /** To the first machine: what this one, which is silent, was home to, and what of it can be brought back. */
  | { op: 'cluster.lost'; membershipId: string }
  /** To the first machine: bring these of its projects back on the others, from their last backup. `cluster.lost` says how far it is. */
  | { op: 'cluster.restore'; membershipId: string; projects: string[] }
  /** To the first machine: this project of a silent machine, of which there is no backup, goes on without its files. */
  | { op: 'cluster.giveUp'; membershipId: string; project: string }
  /** To the first machine: whether Computers may be started on this one of the Site's. Without a membership it is itself. */
  | { op: 'cluster.computers'; node: string; membershipId?: string; on: boolean }
  /**
   * To the first machine: who is in the Site beside it. Asked before a machine whose id it doesn't know counts as out, since
   * a Fleet Console restored from a backup may hold the id of an earlier joining.
   */
  | { op: 'cluster.machines' }
  /** To the first machine: the projects whose backups keep failing. */
  | { op: 'cluster.backups' }
  /**
   * To a machine taken out: remove what made it part of the Site. Refused for another joining than its last, and while a
   * Computer runs on it that is not among `loseComputers`, those a fleet admin chose to end with whatever they have not saved.
   */
  | { op: 'cluster.leave'; membershipId: string; loseComputers?: string[] }

/** What is still on a machine that is to leave. `answers`: whether the cluster hears from it, without which no Computer on it can save its work. */
export type MachineLeaving = {
  projects: number; runs: number; computers: string[]; answers: boolean
  /** The project that is moving off it now: where to, what it waits for, and how far its last part is. */
  moving?: Omit<MovingNow, 'from'>
  /** Projects that moved, and whose old copy is not removed from it yet. */
  oldCopies?: number
  /** It is the last one beside the first, which backs the Site up before it goes. */
  backingUp?: true
}
/** It stays in the Site as it was: `project` is the one that could not be moved, and `why` what is said after its name. */
export type MachineStays = { why: string; project: string }

export type ClusterResults = {
  'cluster.check': ClusterMachineFacts
  'cluster.admit': { node: string; invite: HostEnvelope; machines: string[] }
  'cluster.members': { machines: string[] }
  'cluster.join': { node: string }
  'cluster.welcome': { node: string }
  /** `plan`: absent when the Site did not say in time. `older`: absent when it has none. */
  'cluster.holds': { projects: string[]; computers: string[]; plan?: HomesPlan; older?: OlderCopyOnIt[] }
  'cluster.remove': { machines: string[] } | { leaving: MachineLeaving } | { stays: MachineStays }
  'cluster.keep': { stays: true } | { machines: string[] }
  'cluster.lost': LostProjects
  'cluster.restore': LostProjects
  'cluster.giveUp': LostProjects
  'cluster.computers': { node: string; on: boolean }
  /** `machines`: the addresses of all of them, as they are now. */
  'cluster.machines': { others: SiteMachine[]; machines: string[] }
  'cluster.backups': { failing: FailingBackup[] }
  'cluster.leave': { state: 'removed' }
}

/**
 * A project whose last two backups or more failed, since `since` (ISO). `lastGoodAt`: when the last whole one was taken; null when
 * there is none. `file`: the one that could not be read, by its path in the project; without it `why` says what went wrong.
 */
export type FailingBackup = { project: string; since: string; lastGoodAt: string | null; why: string; file?: string }

/** Older files of a project that nothing removes. `folder`: on that machine, in full. `on`: the machine that keeps the project, by its name in the cluster. */
export type OlderCopyOnIt = OlderCopy & { on: string }

/** `fingerprint`: its host service's. */
export type SiteMachine = { fingerprint: string; membershipId: string; node: string }

/**
 * A project whose home doesn't answer. `backupAt`: when its last backup was taken; null when none can be used. `from`: the
 * machine it was on before, when only that one's backup has it. `outOfReach`: one there is, on a machine that doesn't answer.
 */
export type LostProject = { id: string; backupAt: string | null; from?: string; outOfReach?: { at: string; on: string }; restoring: boolean; problem?: string }
/** `since`: when the machine last changed between answering and not. `to`: the machine with the most space for them; null when none has. */
export type LostProjects = { answers: boolean; since: string | null; projects: LostProject[]; to: string | null }

/** The most machines one Site has: it bounds what a request carries. */
export const CLUSTER_MAX_MACHINES = 64

const NODE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/
const PROCESSOR = /^[A-Za-z0-9_-]{1,32}$/
const VERSION = /^[A-Za-z0-9.-]{1,64}$/
const TOKEN = /^[A-Za-z0-9.:_-]{16,512}$/
const MEMBERSHIP = /^[A-Za-z0-9-]{8,64}$/
const FOLDER = /^(?:\/(?!\.{1,2}(?:\/|$))[A-Za-z0-9_.-]+){1,16}$/
const OCTET = '(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])'
const IPV4 = new RegExp(`^${OCTET}(?:\\.${OCTET}){3}$`)

const text = (shape: RegExp) => (v: unknown): v is string => typeof v === 'string' && shape.test(v)
export const isClusterNode = text(NODE)
export const isMembershipId = text(MEMBERSHIP)
export const isMachineAddress = text(IPV4)
export const isSiteFolder = text(FOLDER)

const fields = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null

export function parseClusterMachineFacts(v: unknown): ClusterMachineFacts | null {
  const f = fields(v)
  if (!f || !text(PROCESSOR)(f.processor) || !isMachineAddress(f.address) || !text(VERSION)(f.version)) return null
  const facts = { processor: f.processor, address: f.address, version: f.version }
  if (f.keeps === undefined) return facts
  const { machine, projects } = fields(f.keeps) ?? {}
  const ids = parseProjectIds(projects)
  return isClusterNode(machine) && ids ? { ...facts, keeps: { machine, projects: ids } } : null
}

/** The Site's machines' addresses, each once and in one order, so the same machines are always the same list. */
export function parseMachineAddresses(v: unknown): string[] | null {
  if (!Array.isArray(v) || !v.length || v.length > CLUSTER_MAX_MACHINES || !v.every(isMachineAddress)) return null
  return [...new Set(v as string[])].sort()
}

/** What was sealed to this machine, once its envelope is opened; null when it is not an invitation. */
export function parseClusterInvite(v: unknown): ClusterInvite | null {
  const i = fields(v)
  return i && isClusterNode(i.node) && isMembershipId(i.membershipId) && isMachineAddress(i.server) && text(TOKEN)(i.token) && isSiteFolder(i.root)
    ? { node: i.node, membershipId: i.membershipId, server: i.server, token: i.token, root: i.root }
    : null
}

/** The most projects one request names. */
export const RESTORE_MAX_PROJECTS = 1_000
const PROJECT_ID = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/
export const parseProjectIds = (v: unknown): string[] | null =>
  Array.isArray(v) && v.length > 0 && v.length <= RESTORE_MAX_PROJECTS && v.every(text(PROJECT_ID)) ? [...new Set(v as string[])] : null
