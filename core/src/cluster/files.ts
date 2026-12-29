/**
 * What a Site's machines share of their files (ADR-0242). Each holds the folders of the projects it is home to and serves
 * single ones to the others, each only while a run there uses it. The Site writes the list in that machine's folder; the
 * files server, the host service's own part of the cluster, reads it and serves nothing else. The first machine, which
 * the Site itself runs on, is served every other one's whole folder.
 */

import { CLUSTER_MAX_MACHINES, isClusterNode } from '../host/cluster.js'
import { ADDRESS_BLOCKS } from '../ports/ports.js'

/** The folder a machine keeps its projects in, at the same path on every machine: there its own, elsewhere mounted. */
export const homeFolder = (root: string, first: string, machine: string): string => (machine === first ? root : `${homesFolder(root)}/${machine}`)
export const homesFolder = (root: string): string => `${root}-homes`

/** A machine's number, which its name in the cluster ends with (`agenthix-2`). */
export function machineNumber(machine: string): number {
  const n = Number(/-(\d{1,2})$/.exec(machine)?.[1])
  if (!(n >= 1 && n <= CLUSTER_MAX_MACHINES)) throw new Error(`${machine} is not the name of a Site's machine`)
  return n
}

/**
 * Under the first machine's folder, written by the Site before it gives a machine its first project: the machines that
 * hold any, each with the projects it is home to, which the host service takes none of out of the Site. A machine that
 * is to leave carries `LEAVING_ANNOTATION`, for which the Site moves those projects, and says here when it can't.
 */
export const HOMES_FILE = 'run/homes.json'

export const LEAVING_ANNOTATION = 'agenthix.io/leaving'

/**
 * `room`: no other machine has the space. `silent`: it doesn't answer, so nothing can be copied from it. The others are
 * of one project that was tried several times. `full`: the disk it was copied to filled up. `different`: its copy was not
 * the same. `backup`: it could not be backed up, before its move or after it, for `file` where one could not be read.
 * `backupRoom`: nor could it, since no machine that may keep its backup has the space. `failed`: anything else.
 */
const CANNOT_LEAVE = ['room', 'silent', 'full', 'different', 'backup', 'backupRoom', 'failed'] as const
export type CannotLeave = (typeof CANNOT_LEAVE)[number]
/** What a project that is to move waits for: that this ends. */
const WAITS_FOR = ['run', 'workflow', 'preview', 'branch'] as const
export type WaitsFor = (typeof WAITS_FOR)[number]
/** `asked`: the annotation's value it answers, so an earlier answer is told from this one's. */
export type StaysBecause = { machine: string; asked: string; why: CannotLeave; project?: string; file?: string }
/** Where a machine's projects would go; `to` is null for each when they don't all fit elsewhere. */
export type HomesPlan = { fits: boolean; projects: { id: string; bytes: number; to: string | null }[] }
export function parseHomesPlan(v: unknown): HomesPlan | null {
  const { fits, projects } = (v ?? {}) as { fits?: unknown; projects?: unknown }
  if (typeof fits !== 'boolean' || !Array.isArray(projects)) return null
  const its = projects.flatMap((p: { id?: unknown; bytes?: unknown; to?: unknown } | null) => (
    isText(p?.id) && typeof p.bytes === 'number' && p.bytes >= 0 && (p.to === null || isClusterNode(p.to)) ? [{ id: p.id, bytes: p.bytes, to: p.to }] : []))
  return its.length === projects.length ? { fits, projects: its } : null
}
/** What is done while the project is locked, in this order. */
const LOCKED_FOR = ['backup', 'copy'] as const
export type LockedFor = (typeof LOCKED_FOR)[number]
/** `locked`: since when nothing is asked of its files, and what for; absent while work goes on. */
export type MovingNow = { project: string; from: string; to: string; waitsFor?: WaitsFor; locked?: { at: string; for: LockedFor } }
/** Under a machine's folder: older files of projects that are kept elsewhere, which nothing removes. `folder`: in there. `lastChanged`: null while it isn't known. */
export const OLDER_COPIES = 'older-copies'
export type OlderCopy = { project: string; folder: string; lastChanged: string | null }
export type HomesList = {
  machines: Record<string, string[]>
  cannotLeave?: StaysBecause[]
  moving?: MovingNow
  /** The projects that moved off each machine and whose old copy is still there. */
  left?: Record<string, string[]>
  /** By machine, without those that have none. */
  older?: Record<string, OlderCopy[]>
}

export const homesList = ({ machines, cannotLeave, moving, left, older }: HomesList): string => JSON.stringify({
  format: 2, machines, ...(cannotLeave?.length ? { cannotLeave } : {}), ...(moving ? { moving } : {}), ...(left && Object.keys(left).length ? { left } : {}),
  ...(older && Object.keys(older).length ? { older } : {}),
})

const isText = (v: unknown): v is string => typeof v === 'string'
const oneOf = <T extends string>(all: readonly T[], v: unknown): v is T => isText(v) && (all as readonly string[]).includes(v)
const listed = (v: unknown): Record<string, string[]> | null => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const all = Object.entries(v as Record<string, unknown>)
  return all.every(([machine, projects]) => isClusterNode(machine) && Array.isArray(projects) && projects.every(isText)) ? (Object.fromEntries(all) as Record<string, string[]>) : null
}
const staysIn = (v: unknown): StaysBecause[] => (Array.isArray(v) ? v : []).flatMap((s: Partial<Record<keyof StaysBecause, unknown>> | null) => {
  const { machine, asked, why, project, file } = s ?? {}
  return isText(machine) && isText(asked) && oneOf(CANNOT_LEAVE, why) ? [{ machine, asked, why, ...(isText(project) ? { project } : {}), ...(isText(file) ? { file } : {}) }] : []
})
const movingIn = (v: unknown): MovingNow | null => {
  const { project, from, to, waitsFor, locked } = (v ?? {}) as Partial<Record<keyof MovingNow, unknown>>
  const { at, for: what } = (locked ?? {}) as { at?: unknown; for?: unknown }
  return isText(project) && isText(from) && isText(to) ? {
    project, from, to, ...(oneOf(WAITS_FOR, waitsFor) ? { waitsFor } : {}),
    ...(isText(at) && !Number.isNaN(Date.parse(at)) && oneOf(LOCKED_FOR, what) ? { locked: { at, for: what } } : {}),
  } : null
}
export const parseOlderCopies = (v: unknown): OlderCopy[] => (Array.isArray(v) ? v : []).flatMap((c: Partial<Record<keyof OlderCopy, unknown>> | null) => {
  const { project, folder, lastChanged } = c ?? {}
  return isText(project) && isText(folder) && new RegExp(`^${ID}$`).test(folder) ? [{ project, folder, lastChanged: isText(lastChanged) && !Number.isNaN(Date.parse(lastChanged)) ? lastChanged : null }] : []
})
const olderIn = (v: unknown): Record<string, OlderCopy[]> => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.entries(v).filter(([machine]) => isClusterNode(machine)).map(([machine, copies]) => [machine, parseOlderCopies(copies)] as const).filter(([, copies]) => copies.length)) : {})
/** Null when it is not one this version knows. */
export function parseHomes(text: string): HomesList | null {
  try {
    const its = JSON.parse(text) as Record<string, unknown>
    const machines = listed(its.machines)
    if (its.format !== 2 || !machines) return null
    const [stays, moving, left, older] = [staysIn(its.cannotLeave), movingIn(its.moving), listed(its.left), olderIn(its.older)]
    return { machines, ...(stays.length ? { cannotLeave: stays } : {}), ...(moving ? { moving } : {}), ...(left ? { left } : {}), ...(Object.keys(older).length ? { older } : {}) }
  } catch {
    return null
  }
}

/** Beside the folders a files server serves: the names of all the Site's machines, and, for the first alone, its whole folder. */
export const SERVED_MACHINES = '.machines'
export const SERVED_WHOLE = '.whole'

/** Under the Site's root: what is to be served, and the files server's word that it is, naming the list it read. */
export const SERVED_LIST = 'run/served.json'
export const SERVED_DONE = 'run/served-done.json'
export const SERVED_FORMAT = 1

/** `folder`: under the Site's root. `to`: the address the machine that uses it has among the cluster's pods. */
export type ServedFolder = { folder: string; to: string }

/** An id as the Site's storage takes one: it never starts with a dot, so it is never `..`. */
const ID = '[A-Za-z0-9_][A-Za-z0-9._-]*'

/** What no container writes at home either: a place's repositories, and what the Site puts ready for a run. */
const READ = new RegExp(`^(?:(?:projects|users)/${ID}/code|run-staging/(?:projects/${ID}|users/${ID}/${ID}))$`)
/** A place's own files, its branches' copies among them, and a runner's home and scratch. */
const WRITTEN = new RegExp(`^(?:(?:projects|users)/${ID}/container|(?:homes|run-scratch)/(?:projects/${ID}|users/${ID}/${ID}))$`)

export const servedForWriting = (folder: string): boolean => WRITTEN.test(folder)

const isServed = (v: unknown): v is ServedFolder => {
  const f = v as Partial<Record<keyof ServedFolder, unknown>> | null
  return typeof f?.folder === 'string' && (READ.test(f.folder) || WRITTEN.test(f.folder)) && typeof f.to === 'string' && /^\d{1,3}(\.\d{1,3}){3}$/.test(f.to)
}

export const servedList = (folders: readonly ServedFolder[]): string => JSON.stringify({ format: SERVED_FORMAT, folders })

/** The list as the Site wrote it; null when any of it is not a folder that may be served. */
export function parseServed(text: string): ServedFolder[] | null {
  try {
    const { format, folders } = JSON.parse(text) as { format?: unknown; folders?: unknown }
    return format === SERVED_FORMAT && Array.isArray(folders) && folders.every(isServed) ? folders.map(({ folder, to }) => ({ folder, to })) : null
  } catch {
    return null
  }
}

/** The address a machine's own programs call its cluster's pods from: the first of its part of them (`spec.podCIDR`). */
export function podAddressOf(podCidr: string): string | null {
  const address = podCidr.split('/')[0] ?? ''
  const [a, b] = ADDRESS_BLOCKS.clusterPods.split('.')
  return new RegExp(`^${a}\\.${b}\\.\\d{1,3}\\.0$`).test(address) ? address : null
}
