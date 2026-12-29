/**
 * An upgrade of HQ (with its site) or of the site (spec §11, diagram 8): every new image's signature checked and
 * the images fetched by digest before anything stops; then everything is locked, stopped and backed up, the compose
 * projects switched to the new pinned images, and the new version checked with nobody let in and nothing sent. If it
 * isn't well, everything goes back to the backup, and the outcome says so in words. The lock and what ends it, also
 * after a crash, are `lifecycle/underLock.ts`'s.
 *
 * On a development build the same upgrade goes to images built on the machine under one tag (`builtUpgrade.ts`),
 * without the signature check and the fetch.
 *
 * Every step and its outcome also goes to the host service's log: an upgrade nobody watches, a scheduled one, never
 * ends without a word.
 */
import type { Progress } from '../sockets/lineServer'
import { installed, type Context } from '../service/context'
import { Refusal } from '../owner/results'
import { cmd, product } from '../cli/words'
import { checkPorts } from '../install/portCheck'
import { checkImages, fetchImages } from '../images/images'
import { sitePins } from '../images/siteImages'
import { hqPins } from '../images/hqImages'
import { partsOf } from '../images/partsOfVersion'
import { exclusive, exclusiveWhenFree, type OnWait } from '../backups/take'
import { checkUpgrade, whoText, type Target } from './rules'
import { startTarget, writeProjects } from '../compose/running'
import { changeLock, readLock, refuseWhileLocked, upgradeLocked } from '../lifecycle/lock'
import { endLock, lockAndBackUp, undo } from '../lifecycle/underLock'
import { errorText, stepsOf } from '../lifecycle/steps'
import { lastOutcome, outcomeOf, type UpgradeOutcome } from './ended'
import { PARTS_OF } from './versions'
import { refuseUnwritable } from './preflight'
import { refuseOldEngine } from '../install/dockerEngine'
import { builtPins, builtText, checkBuiltUpgrade, type BuiltImages } from './builtUpgrade'
import { DEVELOPMENT } from '../images/ownVersion'
import { consoleFollowsHq, moveConsoleWithHq } from './consoleFollows'
import { installationOf } from '../state/installation'
import { upgradeCluster } from '../install/cluster'
import { KERNEL_STEP, refuseWithoutLandlock } from '../install/landlock'

export type { UpgradeOutcome }

type Report = (p: Progress) => void

const named = (ctx: Context, target: Target, to: string) => `Upgrade of ${target === 'hq' ? 'HQ' : whoText(ctx, target)} to ${to}`

/**
 * `built`: on a development build, the tag of the images built here to upgrade to, with `version` the development
 * build's own (`dev`). `scheduled`: the id of the scheduled change it is. `onBusy`: it waits for a backup or change that holds the machine, such as the nightly backup.
 */
export function upgrade(
  ctx: Context, target: Target, version: string, progress: Report,
  opts: { onBusy?: OnWait; built?: string; scheduled?: string } = {},
): Promise<UpgradeOutcome> {
  const built = opts.built ?? null
  // Asked again for the one that has not ended, as the scheduler does after a restart: that one is ended.
  const unfinished = upgradeLocked(ctx, target, version, built)
  const work = async () => {
    const l = readLock(ctx)
    if (unfinished && !l) return lastOutcome(ctx, unfinished)
    if (unfinished && l?.id === unfinished.id) {
      const ended = await endLock(ctx, l.id, stepsOf(ctx, named(ctx, target, built ? builtText(built) : version), progress))
      // It had only stopped what runs here: what was asked for is still to do.
      if (ended.went) return lastOutcome(ctx, unfinished)
    }
    refuseWhileLocked(ctx)
    if (built) checkBuiltUpgrade(ctx, target, built)
    return run(ctx, target, built ? DEVELOPMENT : version, built, progress, opts.scheduled)
  }
  const mine = { lockIsMine: !!unfinished }
  return opts.onBusy ? exclusiveWhenFree(ctx, 'version upgrade', work, opts.onBusy, mine) : exclusive(ctx, 'version upgrade', work, mine)
}

async function run(ctx: Context, target: Target, version: string, builtTag: string | null, progress: Report, scheduled?: string): Promise<UpgradeOutcome> {
  const from = builtTag ? installed(ctx)[target]!.settings.version : checkUpgrade(ctx, target, version)
  const to = builtTag ? builtText(builtTag) : version
  const step = stepsOf(ctx, named(ctx, target, to), progress)
  // Before anything is fetched or stops: HQ at a version this machine's Docker Engine cannot start is never stopped for it.
  if (target === 'hq') await refuseOldEngine(ctx, version, 'upgrade')
  // Before anything is fetched: HQ started again on a port another program took meanwhile would only fail its health check.
  const hq = installed(ctx).hq
  if (target === 'hq' && hq?.port != null) {
    await checkPorts(ctx, [{ port: hq.port, part: 'hq', bind: hq.settings.bind, another: `Free it, or move HQ with ${cmd('hq address <address>')}.` }])
  }
  const paths = await ctx.machinePaths()
  if (!paths) throw new Refusal('failed', 'The host service cannot find its state folder on this machine, so it cannot upgrade. Nothing was changed.')
  await refuseUnwritable(ctx, target, version, paths)
  ctx.log?.(`${named(ctx, target, to)}: from ${builtTag ? 'the images it runs now' : from}.`)
  // The Fleet Console beside HQ goes with it: its image is checked and fetched with HQ's, before anything stops.
  const consoleToo = !builtTag && target === 'hq' && consoleFollowsHq(ctx)
  const parts = partsOf([...PARTS_OF[target], ...(consoleToo ? ['console' as const] : [])], version)
  // Before anything stops: an image that fails its check, or cannot be fetched, leaves everything running as it was.
  let built: BuiltImages | undefined
  const { pins } = builtTag
    ? await step(`Finding ${builtText(builtTag)} on this machine`, async () => {
      const found = await builtPins(ctx, parts, builtTag)
      built = found.built
      return found
    }, () => 'found')
    : await step(`Checking the images are signed by ${product}`, () =>
      checkImages(ctx, parts.map(part => ({ part, version }))), () => 'passes')
  if (!builtTag) {
    await step(target === 'hq' ? `Pulling HQ ${version} and its site` : `Pulling the site ${version}`, () =>
      fetchImages(ctx, parts.filter(part => part !== 'computer').map(part => pins[part]!)))
  }
  // A version is never started where its agents could not work: asked of its agent image, before anything stops.
  await step(KERNEL_STEP, () => refuseWithoutLandlock(ctx, pins.agent!, 'upgrade'), () => 'passes')

  const before = installed(ctx)
  const { id } = await lockAndBackUp(ctx, { why: 'upgrade', target, from, to: version, ...(built ? { built } : {}), ...(scheduled ? { scheduled } : {}) }, step)
  changeLock(ctx, id, (l) => { l.stage = 'trial' })
  try {
    if (installationOf(ctx.state).cluster) {
      await step("Upgrading the Site's cluster and its other machines", () => upgradeCluster(ctx, version, paths),
        late => (late.length ? `done, except on ${late.join(' and ')}, which ${late.length > 1 ? 'follow' : 'follows'} when it can` : 'done'))
    }
    await step(`Starting ${to} to check it, with nobody let in`, async () => {
      const hq = target === 'hq' && before.hq ? { ...before.hq.settings, version, images: hqPins(pins) } : null
      await writeProjects(ctx, hq, { ...before.site!.settings, version, images: sitePins(pins) }, paths, { door: 'trial' })
      await startTarget(ctx, target)
    })
  } catch (err) {
    undo(ctx, id, `${whoText(ctx, target, true)} could not be started on ${to}: ${errorText(err)}.`)
  }
  const ended = await endLock(ctx, id, step)
  const outcome = outcomeOf(ctx, ended as Extract<typeof ended, { why: 'upgrade' }>)
  if (consoleToo && !outcome.rolledBack) {
    const moved = await moveConsoleWithHq(ctx, version, pins)
    ctx.log?.(`${named(ctx, target, to)}: ${moved}`)
  }
  return outcome
}
