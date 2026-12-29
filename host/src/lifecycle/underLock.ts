/**
 * An upgrade and a restore, as far as they are the same, so that whatever goes wrong there is a way back
 * (`lock.ts` holds the record):
 *
 * 1. `lockAndBackUp`: everything is locked and stopped, and what is here is backed up and the backup read back. That
 *    backup is the recovery point. If any of it fails nothing was changed, so what stopped is started again.
 * 2. The change itself, the caller's. Before it writes anything it says so in the record.
 * 3. `endLock`: checks what was changed, goes back to the recovery point if it isn't well, starts everything and unlocks.
 *    It goes by the record alone, so it ends the same way after a crash (`keepEnding`).
 *
 * What was changed first starts on trial: nobody is let in and nothing goes out. Then it starts as usual with the door
 * still closed, and people are let in only once it runs well. From that start on work may have gone out, to people or to
 * other systems, so nothing is put back by itself any more: it stays locked, is tried again, and a person may bring back
 * a backup.
 */
import fs from 'node:fs'
import type { HostTarget } from '@agenthix/core'
import { openChecked } from '../backups/restoreSource'
import { putInPlace } from '../backups/putInPlace'
import { BackupStore } from '../backups/store'
import { copyToLocation, exclusive, holding, takeBackup } from '../backups/take'
import { cmd } from '../cli/words'
import { startDatabases, startTarget, stopEverything, writeProjects } from '../compose/running'
import { settleHere } from '../cluster/raiseK3s'
import { Refusal } from '../owner/results'
import { EndedPartway } from '../scheduled/endedPartway'
import { deliverNotices } from '../scheduled/notices'
import { endLocked } from '../scheduled/scheduler'
import { clockText } from '../scheduled/time'
import { installed, type Context } from '../service/context'
import { readSiteReport, siteContainerOf, type SiteCause } from '../status/siteControl'
import { healthProblem } from '../upgrades/health'
import { noteUpgradeEnd, outcomeOf } from '../upgrades/ended'
import { endWaiting, showWaiting } from '../waiting/container'
import { changeLock, changeText, lock, lockedWhat, readLock, takeOver, unlock, type Lock, type LockFor } from './lock'
import { noteUnlocked, tellHqLocked } from './siteTold'
import { errorText, stepsOf, type Step } from './steps'

/** How soon it is tried again by itself: starting what is whole, and going back, which writes everything again. */
const AGAIN_MS = { start: 10 * 60_000, back: 60 * 60_000 }

async function backUp(ctx: Context, kind: 'beforeUpgrade' | 'beforeRestore'): Promise<NonNullable<Lock['backup']>> {
  const store = new BackupStore(ctx.state)
  const taken = await takeBackup(ctx, kind, { copy: false })
  const found = await store.find(taken.id)
  if (!found) throw new Error('the backup is not where it was written')
  try {
    const { records } = await openChecked(ctx, { kind: 'machine', name: found.name })
    for await (const _ of records) { /* read to its end: every part of it opens and is whole */ }
  } catch (err) {
    fs.rmSync(store.path(found.name), { force: true })
    throw new Error(`the backup could not be read back: ${errorText(err)}`)
  }
  return { id: taken.id, takenAt: taken.takenAt }
}

/**
 * `whenStopped`: a last look that may still refuse, once nothing here can change any more. `stuck`: the lock that can't
 * end and that this change takes the place of, once what is here, which is whole, is backed up; until then it stays.
 */
export async function lockAndBackUp(ctx: Context, change: LockFor, step: Step, whenStopped?: () => Promise<unknown>, stuck?: Lock): Promise<Lock> {
  const { target, why } = change
  const { id } = stuck ?? lock(ctx, change)
  try {
    if (!stuck) await tellHqLocked(ctx, readLock(ctx)!, step)
    // Of what is stuck, it is known from before that stopped.
    const cause = target === 'site' && !stuck ? await unconnected(ctx) : null
    if (cause) changeLock(ctx, id, (r) => { r.unconnected = cause })
    await step(`Stopping ${lockedWhat({ target })}`, () => stopEverything(ctx, target))
    await showWaiting(ctx, { ...readLock(ctx)!, ...change }, 'backup')
    await whenStopped?.()
    let instead = false
    const backup = await step('Taking a sealed backup and checking it', async () => {
      await startDatabases(ctx, target)
      return backUp(ctx, why === 'upgrade' ? 'beforeUpgrade' : 'beforeRestore').catch((err: unknown) => {
        // Where nobody was let in since the backup it already has, that holds all there is to go back to.
        if (!stuck?.backup) throw err
        if (stuck.opened) throw new Error(`${errorText(err)}. People may have worked here since the backup from ${clockText(new Date(stuck.backup.takenAt))}, so what is here is not replaced without one of it`)
        instead = true
        ctx.log?.(`What is here could not be backed up, so the backup from ${stuck.backup.takenAt} stays the one to go back to: ${errorText(err)}`)
        return stuck.backup
      })
    }, b => (instead ? `not possible. If this fails, it goes back to the backup from ${clockText(new Date(b.takenAt))}` : 'done'))
    const l = stuck ? takeOver(ctx, stuck, change, backup) : changeLock(ctx, id, (r) => { r.backup = backup })
    await showWaiting(ctx, l, 'change')
    return l
  } catch (err) {
    const failed = await endLock(ctx, id, step).then(() => null, errorText)
    const said = errorText(err).replace(/\.? Nothing was changed$/, '').replace(/^Not (upgraded|restored): /, '')
    const words = `Not ${why === 'upgrade' ? 'upgraded' : 'restored'}: ${said}. Nothing was changed. ` +
      (failed ? `But ${failed}.` : `${lockedWhat({ target }).replace(/^t/, 'T')} ${target === 'hq' ? 'are' : 'is'} started again as before.`)
    throw err instanceof Refusal ? new Refusal(err.code, words, err.projects) : new Refusal('failed', words)
  }
}

async function unconnected(ctx: Context): Promise<SiteCause | null> {
  const { site } = installed(ctx)
  const container = site && siteContainerOf(site.file)
  return (container ? await readSiteReport(ctx.docker, container).catch(() => null) : null)?.cause ?? null
}

/** What the change was undone for is kept in its record, which is what goes back. */
export const undo = (ctx: Context, id: string, why: string): Lock => changeLock(ctx, id, (l) => { l.stage = 'changing'; l.undone = why })

/**
 * Ends the lock `id`, from wherever its record says it is, and returns the record as it was at its end. Throws
 * `EndedPartway` when it can't: it stays locked, says why, and `keepEnding` tries again. `asked`: by a person, who isn't
 * kept from what is here when nothing of it was changed, even if it doesn't start.
 */
export async function endLock(ctx: Context, id: string, step: Step, asked = false): Promise<Lock> {
  let l = readLock(ctx)
  if (l?.id !== id) throw new Error('This change no longer holds the lock on what is here.')
  try {
    // A crash may have come while K3s was stopped or half replaced, and nothing below works without it.
    if (l.stage !== 'start') await settleHere(ctx)
    if (l.stage === 'trial') l = await tried(ctx, l, step)
    if (l.stage === 'changing') l = await goneBack(ctx, l, step)
    await started(ctx, l, step)
  } catch (err) {
    const now = readLock(ctx) ?? l
    if (asked && now.stage === 'start' && !now.went) {
      // What keeps it from starting may keep this from ending too.
      if (now.target === 'hq') await endWaiting(ctx).catch(() => {})
      noteUnlocked(ctx, now)
      unlock(ctx, id)
      throw new Refusal('failed', `${errorText(err)}. ${lockedWhat(now).replace(/^t/, 'T')} ${now.target === 'hq' ? 'are' : 'is'} no longer locked, since ${changeText(now)} changed nothing. To see how it is: ${cmd('status')}`)
    }
    const againAt = new Date(ctx.now().getTime() + (now.stage === 'start' ? AGAIN_MS.start : AGAIN_MS.back))
    const problem = `${errorText(err)}.`
    changeLock(ctx, id, (r) => { r.problem = problem; r.againAt = againAt.toISOString() })
    ctx.log?.(`Still locked: ${problem}`)
    await showWaiting(ctx, readLock(ctx)!, 'stuck')
    throw new EndedPartway(`${now.undone ? `${now.undone} ` : ''}${problem} ${stillLocked(now, againAt)}`)
  }
  if (l.why === 'upgrade') noteUpgradeEnd(ctx, l)
  noteUnlocked(ctx, l)
  if (l.scheduled && l.went) await endLocked(ctx, l.scheduled, undoneText(ctx, l))
  unlock(ctx, id)
  // Before the copy, which may take long: HQ holds everybody's work until it hears of this.
  await deliverNotices(ctx).catch(() => {})
  await copyOut(ctx, l)
  return l
}

/** Why what was asked for isn't there, once the lock has ended; null when it is. */
export function undoneText(ctx: Context, l: Lock): string | null {
  if (l.went === 'ahead') return null
  if (l.why === 'upgrade') return (outcomeOf(ctx, l) as { reason: string }).reason
  return `Not restored. ${l.undone ?? ''} ${l.target === 'hq' ? 'HQ and its site are' : `The site ${installed(ctx).site!.settings.name} is`} back as before, from the backup taken first.`
}

const stillLocked = (l: Lock, againAt: Date) => `${lockedWhat(l).replace(/^t/, 'T')} ${l.target === 'hq' ? 'stay' : 'stays'} locked, so that nothing is lost. ` +
  `The host service tries again at ${clockText(againAt)}. To try now: ${cmd(`${l.target} unlock`)}`

async function tried(ctx: Context, l: Lock, step: Step): Promise<Lock> {
  const [version, ids] = l.why === 'upgrade' ? [l.to, l.built?.ids] : [installed(ctx)[l.target]!.settings.version, undefined]
  await showWaiting(ctx, l, 'check')
  const problem = await step('Health check', () => healthProblem(ctx, l.target, version, ids, l.why === 'restore' ? l.unconnected : undefined), p => (p ? `fails: ${p}` : 'passes'))
  if (problem) return undo(ctx, l.id, `${l.target === 'hq' ? 'HQ' : 'The site'} did not pass its health check: ${problem}.`)
  return changeLock(ctx, l.id, (r) => { r.stage = 'start'; r.went = 'ahead' })
}

async function goneBack(ctx: Context, l: Lock, step: Step): Promise<Lock> {
  await showWaiting(ctx, l, 'back')
  await step(`Going back to the backup from ${clockText(new Date(l.backup!.takenAt))}`, async () => {
    const found = await new BackupStore(ctx.state).find(l.backup!.id)
    if (!found) throw new Error('the backup taken before it is no longer on this machine')
    await putInPlace(ctx, await openChecked(ctx, { kind: 'machine', name: found.name }), l.target, step)
  }).catch((err: unknown) => {
    throw new Error(`Going back to the backup taken before ${changeText(l)} failed: ${errorText(err)}`)
  })
  return changeLock(ctx, l.id, (r) => {
    r.stage = 'start'
    r.went = 'back'
    delete r.restoredFrom
  })
}

/** Starts what is here, which is whole. */
async function started(ctx: Context, l: Lock, step: Step): Promise<void> {
  // Everything had stopped by then. The same in both files, or the site would be started once more.
  const until = l.backup?.takenAt ?? ctx.now().toISOString()
  const write = async (door: 'open' | 'closed') => {
    const paths = await ctx.machinePaths()
    const { hq, site } = installed(ctx)
    if (!paths || !site) throw new Error('The host service cannot find what it is to start on this machine')
    // Not after a restore that went ahead: what ran when that backup was taken is long over.
    const stoppedFor = l.why === 'restore' && l.went === 'ahead' ? undefined : { until, by: `the ${l.why} of ${l.target === 'hq' ? 'HQ' : site.settings.name}` }
    await writeProjects(ctx, l.target === 'hq' ? hq?.settings ?? null : null, site.settings, paths, { door, restoredFrom: l.restoredFrom, stoppedFor })
  }
  const up = (what: string) => startTarget(ctx, l.target).catch((err: unknown) => { throw new Error(`${what} could not be started: ${errorText(err)}`) })
  const who = lockedWhat(l)
  const opened = async () => {
    changeLock(ctx, l.id, (r) => { r.opened = true })
    await write('open')
    if (l.target === 'hq') await endWaiting(ctx)
    await up(who)
  }
  // Nothing was changed: it runs as it did before, however well that was.
  if (!l.went) return void await step(`Starting ${who} again`, async () => { await opened() })
  await showWaiting(ctx, l, l.went === 'ahead' ? 'check' : 'start')
  await step(`Starting ${who}`, async () => {
    await write('closed')
    await up(who)
    const problem = await healthProblem(ctx, l.target, installed(ctx)[l.target]!.settings.version, l.went === 'ahead' && l.why === 'upgrade' ? l.built?.ids : undefined,
      l.why === 'restore' || l.went === 'back' ? l.unconnected : undefined)
    if (problem) throw new Error(`${l.target === 'hq' ? 'HQ' : 'The site'} was started and doesn't run well: ${problem}`)
  }, () => 'running')
  await step(l.target === 'hq' ? 'Letting people in' : 'Unlocking the site', opened)
}

/** The recovery point also goes where the others are kept, now that nobody waits for it. */
async function copyOut(ctx: Context, l: Lock): Promise<void> {
  if (!l.backup) return
  const store = new BackupStore(ctx.state)
  const found = await store.find(l.backup.id)
  if (found) await copyToLocation(ctx, store, found.name)
}

/** A person's *try now*, and the host service's own. */
export function tryAgain(ctx: Context, target: HostTarget, step?: Step, asked = false): Promise<Lock> {
  return exclusive(ctx, 'change', async () => {
    const l = readLock(ctx)
    if (l?.target !== target) throw new Refusal('conflict', `${lockedWhat({ target }).replace(/^t/, 'T')} ${target === 'hq' ? 'are' : 'is'} not locked, so there is nothing to do. To see how it is: ${cmd('status')}`)
    return endLock(ctx, l.id, step ?? stepsOf(ctx, `Ending ${changeText(l)}`), asked)
  }, { lockIsMine: true })
}

/**
 * Ends what a crash, or a try that failed, left locked: as the host service starts, and then at the times its record
 * says. A waiting page that could not be taken away when its lock ended goes too: it has HQ's port. Returns the stop function.
 */
export function keepEnding(ctx: Context, log: (line: string) => void = () => {}, everyMs = 15_000): () => void {
  let first = true
  let pageGone = false
  const tick = () => {
    const l = readLock(ctx)
    const due = first || !l?.againAt || Date.parse(l.againAt) <= ctx.now().getTime()
    if (holding()) return
    first = false
    if (l) pageGone = false
    else if (!pageGone) endWaiting(ctx).then(() => { pageGone = true }, () => {})
    if (l && due) tryAgain(ctx, l.target).then(() => {}, err => log(errorText(err)))
  }
  tick()
  const timer = setInterval(tick, everyMs)
  timer.unref?.()
  return () => clearInterval(timer)
}
