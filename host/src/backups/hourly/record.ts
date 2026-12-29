/** What the Site's first machine remembers of the hourly backups, and where each is. */
import crypto from 'node:crypto'
import fs from 'node:fs'
import { HOMES_FILE, homeFolder, parseHomes, type HomesList } from '@agenthix/core'
import { siteFolder } from '../../cluster/files'
import type { Context } from '../../service/context'
import { installationOf, type ClusterMachine } from '../../state/installation'
import { Refusal } from '../../owner/results'
import { BEGAN, Repository } from './repository'

/**
 * One whole backup. `machine`: the one whose files it is of. `snapshot`: restic's id of it, or, of what isn't a
 * project's, the id all its parts carry. `before`: from before a person restored the project's files; it is used only
 * where there is no other, and nothing clears it. `with`: the projects' snapshots that a restore of this one brings back too.
 * `without`: the projects whose newest it doesn't have, since that could not be taken beside it.
 */
export type Backup = { machine: string; keptOn: string; at: string; snapshot: string; before?: true; with?: string[]; without?: string[] }
/** Its last tries, each of which failed. `file`: the one that can't be read. `machine`: where it was tried. */
export type Failure = { at: string; since: string; times: number; machine: string; why: string; file?: string }
export type Kept = { backups: Backup[]; failed?: Failure }
export type HourlyRecord = {
  triedHour?: string
  projects: Record<string, Kept>
  /** Of all on the first machine that isn't a project's. */
  site: Kept
  /** By machine: the last time every project on it was backed up. */
  allAt?: Record<string, string>
  clearedAt?: string
  /** Since when the Site has one machine again. */
  aloneSince?: string
  /** A person's key (recoveryKey.ts): when it was made, and the machines whose copy of the first one's it opens. */
  keyMadeAt?: string
  keyOn?: string[]
}

const FILE = ['backups', 'hourly', 'record.json']

export function readHourly(ctx: Context): HourlyRecord {
  const v = ctx.state.readJson(...FILE) as Partial<HourlyRecord> | null
  return { ...v, projects: v?.projects ?? {}, site: v?.site ?? { backups: [] } }
}
export function changeHourly(ctx: Context, change: (r: HourlyRecord) => void): void {
  const now = readHourly(ctx)
  change(now)
  ctx.state.writeJson(FILE, now)
}

export function failed(its: Kept, machine: string, at: string, { why, file }: { why: string; file?: string }): void {
  its.failed = { at, since: its.failed?.since ?? at, times: (its.failed?.times ?? 0) + 1, machine, why, ...(file ? { file } : {}) }
}

/**
 * Once a person had files put back: what was backed up before that may hold what those lack, so it stays. `id`: of one
 * project; without it, of all there is.
 */
export function keepFromBefore(ctx: Context, id?: string): void {
  changeHourly(ctx, (r) => {
    for (const its of id === undefined ? [r.site, ...Object.values(r.projects)] : [r.projects[id]]) for (const b of its?.backups ?? []) b.before = true
  })
}

/** The Site's first machine while the Site has others: the only one that takes hourly backups. */
export function severalHere(ctx: Context): (ClusterMachine & { others: NonNullable<ClusterMachine['others']> }) | null {
  const here = installationOf(ctx.state).cluster
  return here && !here.joined && here.others?.length ? { ...here, others: here.others } : null
}

/** Read from the Site's folder on this machine, so it costs no container. Null when it can't be told. */
export function homesNow(ctx: Context): HomesList | null {
  try {
    return parseHomes(fs.readFileSync(ctx.state.path('site', 'data', HOMES_FILE), 'utf8'))
  } catch {
    return null
  }
}

/** The names in a folder of the Site on this machine; null when it can't be read. */
export function namesHere(ctx: Context, folder: string): string[] | null {
  try {
    return fs.readdirSync(ctx.state.path('site', 'data', folder))
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? [] : null
  }
}

/** As `namesHere`, without what isn't a folder. */
export function foldersHere(ctx: Context, folder: string): string[] | null {
  try {
    return fs.readdirSync(ctx.state.path('site', 'data', folder), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? [] : null
  }
}

export async function statePath(ctx: Context): Promise<string> {
  const paths = await ctx.machinePaths()
  if (!paths) throw new Refusal('failed', 'The host service cannot find its state folder on this machine.')
  return paths.state.replace(/\/+$/, '')
}

/** Beside the projects of a machine after the first. */
export const KEPT = 'kept-backups'

/** The key is made here, kept here alone, and never leaves with the backups. */
export async function repositoryOf(ctx: Context, machine: string, keptOn: string, stop?: AbortSignal): Promise<Repository> {
  const state = await statePath(ctx)
  const here = installationOf(ctx.state).cluster!.machine
  const key = ['backups', 'hourly', `${machine}.key`]
  if (!fs.existsSync(ctx.state.path(...key))) ctx.state.writePrivate(key, crypto.randomBytes(32).toString('base64url'))
  let folder: string
  if (keptOn === here) {
    fs.writeFileSync(`${ctx.state.folder('backups', 'hourly', machine)}/${BEGAN}`, '')
    folder = `${state}/backups/hourly/${machine}`
  } else {
    const theirs = homeFolder(await siteFolder(ctx), here, keptOn)
    folder = `${theirs}/${KEPT}/${machine}`
    // Where that machine's folder isn't mounted, nothing may be written: it would stay on this one.
    await ctx.machineItself!.script('mountpoint -q "$1" || { echo "its files cannot be reached" >&2; exit 1; }; mkdir -p "$2"; : > "$2/$3"', [theirs, folder, BEGAN])
  }
  return new Repository(ctx.backupIO, { folder, key: `${state}/${key.join('/')}` }, machine, stop)
}
