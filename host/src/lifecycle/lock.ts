/**
 * The lock: the one record of an upgrade or a restore that has stopped what runs here and has not ended. It is written,
 * and on the disk, before anything stops, and goes once everything runs again. While it is there, whatever would use,
 * start, back up or change what is here asks `refuseWhileLocked` and is refused; only the change it belongs to
 * goes on, by the record's id.
 *
 * Its stage says what is on the disk:
 * - `start`: whole. It only has to be started.
 * - `changing`: perhaps half-written. It has to be put back before anything starts.
 * - `trial`: a new version is being checked, with nobody let in.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import type { HostTarget, MachineLock, SiteCause } from '@agenthix/core'
import { Refusal } from '../owner/results'
import type { Context } from '../service/context'
import { cmd } from '../cli/words'
import { whenText } from '../scheduled/time'
import { builtText, type BuiltImages } from '../upgrades/builtUpgrade'
import { readUpgrades, writeUpgrades, type Stopping, type UnderWay } from '../upgrades/settings'

export type LockStage = 'start' | 'changing' | 'trial'

type Common = {
  id: string
  /** When it was locked. */
  at: string
  target: HostTarget
  stage: LockStage
  /** The recovery point: the backup taken after everything stopped, and read back. Null until there is one. */
  backup: { id: string; takenAt: string } | null
  /** What became of the change: it is made, or it was undone, and why. Absent until either. */
  went?: 'ahead' | 'back'
  undone?: string
  /** What is here was put back from a backup of this time, and HQ is to be told so. */
  restoredFrom?: string
  /** Why the site wasn't connected to HQ on another machine before anything stopped: what is put in its place isn't judged by the same. */
  unconnected?: SiteCause
  /** The door was opened to people, though not everything ran: they may have worked here since the recovery point. */
  opened?: true
  /** The scheduled change it is, which ends with it (`scheduled/scheduler.ts`). */
  scheduled?: string
  /** Why the last try to end it failed, in words, and when it is tried again. */
  problem?: string
  againAt?: string
}

export type Lock = Common & (
  /** `built`: to images built on this machine, `to` then being the development build's own version. */
  | { why: 'upgrade'; from: string; to: string; built?: BuiltImages }
  /** `restoring`: when the backup it brings back was taken. */
  | { why: 'restore'; restoring: string }
)

/** What a change says of itself as it locks; the rest is the record's own. */
export type LockFor = { scheduled?: string } & (
  | { why: 'upgrade'; target: HostTarget; from: string; to: string; built?: BuiltImages }
  | { why: 'restore'; target: HostTarget; restoring: string }
)

const FILE = 'lock.json'

type Has = Pick<Context, 'state'>

export const readLock = (ctx: Has): Lock | null => ctx.state.readJson(FILE) as Lock | null

/** Locks what is here. Refused while an earlier one has not ended. */
export function lock(ctx: Pick<Context, 'state' | 'now'>, change: LockFor): Lock {
  refuseWhileLocked(ctx)
  const record: Lock = { id: crypto.randomUUID(), at: ctx.now().toISOString(), stage: 'start', backup: null, ...change }
  ctx.state.writeJson([FILE], record)
  return record
}

/** Changes the record of `id`. Another's, or one that has ended, is an error: its change must not go on. */
export function changeLock(ctx: Has, id: string, change: (l: Lock) => void): Lock {
  const record = own(ctx, id)
  change(record)
  if (record.stage !== 'start' && !record.backup) throw new Error('Nothing here is changed before its backup is taken.')
  ctx.state.writeJson([FILE], record)
  return record
}

/** A person's restore takes the place of `stuck`, which can't end: one write, so that it is locked throughout. `backup`: the one to go back to. */
export function takeOver(ctx: Has, stuck: Lock, change: LockFor, backup: NonNullable<Lock['backup']>): Lock {
  own(ctx, stuck.id)
  const record: Lock = { id: crypto.randomUUID(), at: stuck.at, stage: 'changing', backup, ...(stuck.unconnected ? { unconnected: stuck.unconnected } : {}), ...change }
  ctx.state.writeJson([FILE], record)
  return record
}

export function unlock(ctx: Has, id: string): void {
  if (own(ctx, id).stage !== 'start') throw new Error('What is here is not known to be whole, so it stays locked.')
  fs.rmSync(ctx.state.path(FILE), { force: true })
}

function own(ctx: Has, id: string): Lock {
  const record = readLock(ctx)
  if (record?.id !== id) throw new Error('This change no longer holds the lock on what is here.')
  return record
}

const cap = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}`
/** `HQ and its site`, `the site`. */
export const lockedWhat = (l: Pick<Lock, 'target'>) => (l.target === 'hq' ? 'HQ and its site' : 'the site')
export const changeText = (l: Lock): string => (l.why === 'upgrade' ? `the upgrade to ${l.built ? builtText(l.built.tag) : l.to}` : 'a restore')
export const unlockCommand = (l: Pick<Lock, 'target'>) => cmd(`${l.target} unlock`)
/** Once it can't end by itself, a person may bring back a backup instead: the one taken before it, or another. */
export const mayRestore = (l: Lock): boolean => !!l.problem

/** The upgrade to this version that has not ended, when it is what holds the lock. */
export function upgradeLocked(ctx: Has, target: HostTarget, to: string, built: string | null = null): Extract<Lock, { why: 'upgrade' }> | null {
  const l = readLock(ctx)
  return l?.why === 'upgrade' && l.target === target && (l.built?.tag ?? null) === built && (built || l.to === to) ? l : null
}

/** As it is told: to `status`, and to the Fleet Console with the machine's figures. */
export function machineLock(ctx: Has): MachineLock | null {
  const l = readLock(ctx)
  return l && {
    target: l.target, why: l.why, since: l.at, backupAt: l.backup?.takenAt ?? null,
    to: l.why === 'upgrade' ? (l.built ? builtText(l.built.tag) : l.to) : null,
    ...(l.undone ? { undone: l.undone } : {}),
    ...(l.problem && l.againAt ? { stuck: { why: l.problem, againAt: l.againAt } } : {}),
  }
}

export function refuseWhileLocked(ctx: Has & { now?: () => Date }): void {
  const l = readLock(ctx)
  if (!l) return
  const until = l.problem
    ? `The host service tries again by itself. To see why, and what you can do: ${cmd('status')}`
    : 'Try again when it has ended.'
  throw new Refusal('conflict', `${cap(lockedWhat(l))} ${l.target === 'hq' ? 'are' : 'is'} locked since ${whenText(new Date(l.at), ctx.now?.() ?? new Date())}, because ${changeText(l)} has not ended. ${until} Nothing was changed.`)
}

/**
 * Takes over what an earlier host service recorded of an unfinished upgrade in `upgrades.json`. Called as the host
 * service starts, before anything asks. The lock is written first: cut short in between, this finishes the next time.
 */
export function takeOverUpgradeRecords(ctx: Has): void {
  const { underWay, stopping } = readUpgrades(ctx.state)
  if (!underWay && !stopping) return
  if (!readLock(ctx)) ctx.state.writeJson([FILE], underWay ? ofUnderWay(underWay) : ofStopping(stopping!))
  writeUpgrades(ctx.state, (s) => { s.underWay = s.stopping = null })
}

const ofUnderWay = (u: UnderWay): Lock => ({
  id: crypto.randomUUID(), why: 'upgrade', target: u.target, from: u.from, to: u.to, at: u.backupTakenAt,
  // With a problem, putting it back had begun and failed; without, the new version may have started.
  stage: u.problem ? 'changing' : 'trial',
  backup: { id: u.backupId, takenAt: u.backupTakenAt }, ...(u.built ? { built: u.built } : {}),
  ...(u.problem ? { undone: u.problem } : {}),
})

const ofStopping = (s: Stopping): Lock => ({
  id: crypto.randomUUID(), why: 'upgrade', target: s.target, from: s.from, to: s.to, at: s.at, stage: 'start', backup: null, ...(s.built ? { built: { tag: s.built, ids: {} } } : {}),
})
