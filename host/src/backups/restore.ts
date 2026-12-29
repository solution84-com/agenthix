/**
 * Restoring over what runs on this machine (spec §12, adr-0112), from the Fleet Console's *Restore…*: HQ's machine goes
 * back with HQ and its site; another machine's site alone, as the same site, which keeps its name, its credential and
 * HQ's address. Everything is locked and backed up first, so a restore that fails goes back to how it was
 * (`lifecycle/underLock.ts`), and one that worked can be undone by restoring that backup.
 *
 * It is also the way out when an upgrade or a restore can't end: then it is allowed while locked, from the backup taken
 * before that change or any other. A restore onto a machine where nothing runs yet is `restoreEmpty.ts`'s.
 */
import fs from 'node:fs'
import type { HostTarget } from '@agenthix/core'
import type { Progress } from '../sockets/lineServer'
import { checkImages, fetchImages } from '../images/images'
import { siteImagesWanted, sitePins, siteRefs } from '../images/siteImages'
import { POSTGRES_IMAGE } from '../images/published'
import { refuseOldEngine } from '../install/dockerEngine'
import { startTarget, writeProjects } from '../compose/running'
import { changeLock, mayRestore, readLock, refuseWhileLocked, takeOver, type Lock, type LockFor } from '../lifecycle/lock'
import { errorText, stepsOf, type Step } from '../lifecycle/steps'
import { endLock, lockAndBackUp, undo, undoneText } from '../lifecycle/underLock'
import { anySuspended, suspendedNow } from '../lifecycle/suspend'
import { Refusal } from '../owner/results'
import { installed, type Context, type StoredSite } from '../service/context'
import { noteReplaced } from '../upgrades/ended'
import { keepFromBefore, severalHere } from './hourly/record'
import { putInPlace } from './putInPlace'
import { restoreImages, RESTORED_NOTE, type RestoreResult } from './restoreEmpty'
import { openChecked, type Checked, type SourceRef } from './restoreSource'
import { refuseWhereMoved, type HomesRecorded } from './sameHomes'
import { BackupStore } from './store'
import { exclusive } from './take'

/** `scheduled`: the id of the scheduled change it is. */
export function restoreHere(ctx: Context, ref: SourceRef, key: string | undefined, progress: (p: Progress) => void, scheduled?: string): Promise<RestoreResult> {
  return exclusive(ctx, 'restore', async () => {
    if (anySuspended(ctx)) throw new Refusal('conflict', `Not restored: ${suspendedNow(ctx)} Nothing was changed.`)
    const stuck = readLock(ctx)
    if (stuck && !mayRestore(stuck)) refuseWhileLocked(ctx)
    const step = stepsOf(ctx, 'Restore', progress)
    const checked = await step('Checking the key', () => openChecked(ctx, ref, key), () => 'passes')
    const { header, manifest } = checked
    try {
      const target: HostTarget = installed(ctx).hq ? 'hq' : 'site'
      fitsHere(ctx, checked)
      // Going back to the backup the lock names is never refused: nothing has moved since.
      const last = stuck ? await homesThen(ctx, stuck) : undefined
      const back = !!stuck && header.id === stuck.backup?.id
      const look = async () => { if (!back) await refuseWhereMoved(ctx, manifest.homes, last) }
      await look()
      // Before anything stops: an HQ this machine's Docker Engine cannot start is never restored.
      if (manifest.hq) await refuseOldEngine(ctx, manifest.hq.version, 'restore')
      if (ctx.figuresWarning) throw new Refusal('failed', ctx.figuresWarning)
      const images = await step('Checking the images are signed', () => imagesOf(ctx, checked), () => 'passes')
      const { id } = await locked(ctx, stuck, { why: 'restore', target, restoring: header.takenAt, ...(scheduled ? { scheduled } : {}) }, step, look)
      try {
        if (severalHere(ctx)) keepFromBefore(ctx)
        await putInPlace(ctx, checked, target, step, images)
        ctx.state.folder('site', 'data')
        fs.writeFileSync(ctx.state.path('site', 'data', RESTORED_NOTE), `${JSON.stringify({ night: header.night, takenAt: header.takenAt })}\n`, { mode: 0o644 })
        await ctx.backupIO.flush()
        changeLock(ctx, id, (l) => { l.stage = 'trial'; l.restoredFrom = header.takenAt })
        await step('Starting it to check it, with nobody let in', async () => {
          const { hq, site } = installed(ctx)
          await writeProjects(ctx, target === 'hq' ? hq!.settings : null, site!.settings, (await ctx.machinePaths())!, { door: 'trial' })
          await startTarget(ctx, target)
        })
      } catch (err) {
        undo(ctx, id, `The restore stopped partway: ${errorText(err)}.`)
      }
      const ended = await endLock(ctx, id, step)
      const { hq, site } = installed(ctx)
      if (ended.went === 'back') throw new Refusal('failed', undoneText(ctx, ended)!)
      return { hqAddress: hq?.settings.address ?? null, siteName: site!.settings.name, night: header.night, takenAt: header.takenAt, holds: header.holds, hqAnswers: !!hq }
    } finally {
      await checked.records.return(undefined)
    }
  }, { lockIsMine: true })
}

/**
 * The lock this restore is done under. One that is stuck gives way to it: where what is here is whole, that is backed up
 * first like anything else; where it is half-written, its own backup stays the one to go back to.
 */
async function locked(ctx: Context, stuck: Lock | null, change: Extract<LockFor, { why: 'restore' }>, step: Step, look: () => Promise<void>): Promise<Lock> {
  const half = stuck && stuck.stage !== 'start'
  let l = half ? takeOver(ctx, stuck, change, stuck.backup!) : await lockAndBackUp(ctx, change, step, look, stuck ?? undefined)
  if (l.stage === 'start') l = changeLock(ctx, l.id, (r) => { r.stage = 'changing' })
  if (stuck?.why === 'upgrade') noteReplaced(ctx, stuck, change.restoring)
  return l
}

/** Which of the site's machines kept which project when the lock's backup was taken. Nothing moves while it is locked. */
async function homesThen(ctx: Context, stuck: Lock): Promise<HomesRecorded | undefined> {
  const found = stuck.backup && await new BackupStore(ctx.state).find(stuck.backup.id)
  if (!found) return undefined
  try {
    const { manifest, records } = await openChecked(ctx, { kind: 'machine', name: found.name })
    await records.return(undefined)
    return manifest.homes ?? undefined
  } catch {
    return undefined
  }
}

async function imagesOf(ctx: Context, { manifest }: Checked) {
  if (manifest.hq) return restoreImages(ctx, { ...manifest, console: null })
  const { pins } = await checkImages(ctx, siteImagesWanted(manifest.site.version))
  await fetchImages(ctx, [POSTGRES_IMAGE, ...siteRefs(pins, manifest.site.version)])
  const site: StoredSite = { ...manifest.site, images: sitePins(pins) }
  return { hq: null, site }
}

/** A backup goes back over what runs here only when it holds the same: HQ with its site, or this site alone. */
function fitsHere(ctx: Context, { header, manifest }: Checked): void {
  const here = installed(ctx)
  if (!here.site) throw new Refusal('not_installed', `No site runs on ${ctx.machine.name}, so there is nothing to restore to an earlier night.`)
  if (header.holds.includes('hq') !== !!here.hq) {
    throw new Refusal('conflict', here.hq
      ? `This backup holds a site alone, and ${ctx.machine.name} runs HQ: HQ's machine goes back with HQ. Nothing was changed.`
      : `This backup holds HQ and its site, and HQ does not run on ${ctx.machine.name}. Nothing was changed.`)
  }
  if (!here.hq && manifest.site.installedAt !== here.site.settings.installedAt) {
    throw new Refusal('conflict', `This backup, taken ${header.takenAt}, is of a site that ran on ${ctx.machine.name} before the one there now, so it is not restored over it. Nothing was changed.`)
  }
}
