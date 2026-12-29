/**
 * The bin an erase leaves (host-management spec §15, diagram 9): like any service's recycle bin. The final sealed
 * backup, and the backups taken before it, move out of the nightly folder into the bin, where nightly pruning
 * never reaches; the copies in the backup location stay where they are. For the grace period a restore brings
 * the erased HQ or site back from the bin; after it everything is purged, the backup location's copies included.
 *
 * Each erase is an entry of its own, purged at its own time: erasing again what was installed since keeps the earlier
 * entry, and a restore brings back the newest. An erase that stopped partway is an entry not yet `complete`; asking
 * for the erase again finishes it, with the final backup it took before anything was removed.
 *
 * A purge that cannot reach the backup location keeps the entry and tries again, saying why in `status`, rather
 * than forgetting copies it was asked to remove.
 */
import fs from 'node:fs'
import type { HostTarget } from '@agenthix/core'
import { installed, type Context } from '../service/context'
import type { Progress } from '../sockets/lineServer'
import { Refusal } from '../owner/results'
import { cmd } from '../cli/words'
import { BackupStore } from '../backups/store'
import { restorePartway } from '../backups/partway'
import { restoreHere } from '../backups/restore'
import { restoreOnNewMachine, type RestoreResult } from '../backups/restoreEmpty'
import { restoreErasedSite } from '../backups/siteRestore'
import { changeText, mayRestore, readLock, refuseWhileLocked } from './lock'

/** How long an erase can be undone (spec §15). */
export const GRACE_DAYS = 30
const DAY_MS = 24 * 60 * 60_000
const FILE = 'bin.json'

export type BinEntry = {
  target: HostTarget
  hqAddress: string | null
  siteName: string
  erasedAt: string
  purgeAfter: string
  /** The final backup's file name; first of `backups`. */
  finalBackup: string
  /** Every backup moved into the bin, the final one first. */
  backups: string[]
  /** The backup location's copies of what was erased, as they were at the erase; null when none is set. */
  location: { path: string; names: string[] } | null
  /** The `installedAt` of the HQ or site erased, so a retry finishes this erase and not one of a later install. */
  installedAt?: string
  /** False while the running data is not all removed: the erase stopped partway, and asking again finishes it. */
  complete?: boolean
  /** Until its backups are all in the bin, before which nothing is removed: asked again, the erase takes a new final backup. */
  moving?: true
  /** Why the last purge could not finish; it is tried again. */
  purgeProblem?: string
}

export const purgeAfterOf = (from: Date) => new Date(from.getTime() + GRACE_DAYS * DAY_MS)

const dirOf = (ctx: Context) => ctx.state.folder('bin')

export function binEntries(ctx: Context): BinEntry[] {
  const v = ctx.state.readJson('bin', FILE) as { entries?: unknown } | null
  return Array.isArray(v?.entries) ? (v.entries as BinEntry[]) : []
}

function write(ctx: Context, entries: BinEntry[]): void {
  ctx.state.writeJson(['bin', FILE], { entries })
}

/**
 * Records the entry, whose final backup is the one that restores. `moveIntoBin` then moves the backups: cut short in
 * between, they are in a list. `before` is such an entry, which this one takes the place of, with its backups.
 */
export function putInBin(ctx: Context, entry: Omit<BinEntry, 'backups' | 'moving'>, others: string[], before: BinEntry | null = null): BinEntry {
  const backups = [...new Set([entry.finalBackup, ...others, ...before?.backups ?? []])]
  const location = entry.location && before?.location?.path === entry.location.path
    ? { path: entry.location.path, names: [...new Set([...entry.location.names, ...before.location.names])] } : entry.location ?? before?.location ?? null
  const full: BinEntry = { ...entry, backups, location, moving: true }
  write(ctx, [...binEntries(ctx).filter(e => !before || !sameEntry(e, before)), full])
  return full
}

/** Throws where the final backup is in neither folder: nothing may be removed without it. */
export function moveIntoBin(ctx: Context, entry: BinEntry): BinEntry {
  const store = new BackupStore(ctx.state)
  const dir = dirOf(ctx)
  for (const name of entry.backups) if (fs.existsSync(store.path(name))) fs.renameSync(store.path(name), `${dir}/${name}`)
  if (!fs.existsSync(`${dir}/${entry.finalBackup}`)) throw new Error(`the final backup, ${entry.finalBackup}, is not on this machine any more`)
  const { moving: _moving, ...moved } = entry
  write(ctx, binEntries(ctx).map(e => (sameEntry(e, entry) ? moved : e)))
  return moved
}

const sameEntry = (a: BinEntry, b: BinEntry) => a.finalBackup === b.finalBackup

/** The erase of this install of `target` that stopped partway, if one is in the bin. */
export function unfinishedErase(ctx: Context, target: HostTarget, installedAt: string | undefined): BinEntry | null {
  return binEntries(ctx).find(e => e.target === target && e.complete === false && e.installedAt === installedAt) ?? null
}

/** Records that the erase in `entry` removed all the running data. */
export function eraseCompleted(ctx: Context, entry: BinEntry): BinEntry {
  const done = { ...entry, complete: true }
  write(ctx, binEntries(ctx).map(e => (sameEntry(e, entry) ? done : e)))
  return done
}

/** Removes what each entry whose grace period has passed holds, here and in the backup location. */
export async function purgeDue(ctx: Context): Promise<void> {
  const now = ctx.now()
  const kept: BinEntry[] = []
  for (const entry of binEntries(ctx)) {
    if (now.getTime() < Date.parse(entry.purgeAfter)) {
      kept.push(entry)
      continue
    }
    const left: string[] = []
    let problem: string | undefined
    for (const name of entry.location?.names ?? []) {
      try {
        await ctx.backupIO.folder.remove(entry.location!.path, name)
      } catch (err) {
        left.push(name)
        problem = `The copies in ${entry.location!.path} could not be removed: ${err instanceof Error ? err.message : String(err)}`
      }
    }
    if (problem) {
      kept.push({ ...entry, location: { path: entry.location!.path, names: left }, purgeProblem: problem })
      continue
    }
    for (const name of entry.backups) fs.rmSync(`${dirOf(ctx)}/${name}`, { force: true })
  }
  write(ctx, kept)
}

/** Every hour: purges what is due. Returns the stop function. */
export function startBinPurge(ctx: Context, intervalMs = 60 * 60_000, log: (line: string) => void = () => {}): () => void {
  const tick = () => { purgeDue(ctx).catch(err => log(`The erased backups' purge: ${err instanceof Error ? err.message : String(err)}`)) }
  tick()
  const timer = setInterval(tick, intervalMs)
  timer.unref?.()
  return () => clearInterval(timer)
}

/**
 * Brings back how the machine was before an upgrade or a restore that can't end, or another backup of it (`backupId`), else
 * what was erased from the bin, as a restore onto a machine where nothing runs. The backups go back to the nightly folder
 * first, where a restore reads them, and return to the bin if the restore does not finish.
 */
export async function restoreFromBin(ctx: Context, target: HostTarget, progress: (p: Progress) => void, backupId?: string): Promise<RestoreResult> {
  const l = readLock(ctx)
  if (l) {
    const id = backupId ?? l.backup?.id
    if (!mayRestore(l) || !id || l.target !== target) refuseWhileLocked(ctx)
    const found = await new BackupStore(ctx.state).find(id!)
    if (!found) throw new Refusal('not_found', `That backup is not on ${ctx.machine.name}. Nothing was changed. To choose another: ${cmd(`${target} restore`)}`)
    return restoreHere(ctx, { kind: 'machine', name: found.name }, undefined, progress)
  }
  const entry = binEntries(ctx).filter(e => e.target === target).at(-1)
  if (!entry) {
    throw new Refusal('not_found', target === 'hq'
      ? `No erased HQ is kept on ${ctx.machine.name}. To bring HQ back from a backup location or an export: ${cmd('restore --from <folder or file>')}`
      : `No erased site is kept on ${ctx.machine.name}.`)
  }
  const store = new BackupStore(ctx.state)
  const dir = dirOf(ctx)
  const back = () => { for (const n of entry.backups) if (fs.existsSync(store.path(n))) fs.renameSync(store.path(n), `${dir}/${n}`) }
  const leaveBin = () => {
    for (const n of entry.backups.slice(1)) if (fs.existsSync(`${dir}/${n}`)) fs.renameSync(`${dir}/${n}`, store.path(n))
    write(ctx, binEntries(ctx).filter(e => !sameEntry(e, entry)))
  }
  // Already there when the host service ended in the middle of the last try.
  if (fs.existsSync(`${dir}/${entry.finalBackup}`)) fs.renameSync(`${dir}/${entry.finalBackup}`, store.path(entry.finalBackup))
  const whole = () => !!installed(ctx)[target] && !restorePartway(ctx)
  const wasHere = whole()
  let result: RestoreResult
  try {
    // The bin's backup is sealed to this machine's own key, so no key is asked for.
    result = target === 'site'
      ? await restoreErasedSite(ctx, entry.finalBackup, progress)
      : await restoreOnNewMachine(ctx, { kind: 'machine', name: entry.finalBackup }, '', progress)
  } catch (err) {
    // Once all of it is back, only its start failed.
    if (!wasHere && whole()) leaveBin()
    else back()
    throw err
  }
  leaveBin()
  return result
}
