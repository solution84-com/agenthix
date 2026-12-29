/**
 * What an upgrade may do, checked before anything changes and again when a scheduled one runs (spec §11): forward
 * only, to a published version, from images that were themselves published, and no further than the host service's
 * own major and minor version — a newer one needs the host service switched first (`hostService.ts`).
 */
import { installed, type Context } from '../service/context'
import { Refusal } from '../owner/results'
import { cmd } from '../cli/words'
import { isPublishedVersion } from '../images/published'
import { installationOf } from '../state/installation'
import { refuseWhileRestorePartway } from '../backups/partway'
import { upgradeLocked } from '../lifecycle/lock'
import { anySuspended, suspendedNow } from '../lifecycle/suspend'
import { compare, lineOf, sameLine } from './versions'
import { freshLineCrossed } from './installFresh'

export type Target = 'hq' | 'site'

const NOTHING = 'Nothing was changed.'

/** `HQ`, or `the site hq-box`; capitalised at the start of a sentence. */
export function whoText(ctx: Context, target: Target, start = false): string {
  if (target === 'hq') return 'HQ'
  const name = installed(ctx).site?.settings.name ?? ctx.machine.name
  return `${start ? 'The' : 'the'} site ${name}`
}

/** The version the target runs now, refusing in words what cannot be upgraded at all. */
export function currentVersion(ctx: Context, target: Target): string {
  const here = installed(ctx)
  const part = here[target]
  if (!part) {
    throw new Refusal('not_installed', target === 'hq'
      ? `No HQ here: ${ctx.machine.name} runs no HQ. These commands run on HQ's own machine.`
      : `No site runs on ${ctx.machine.name}. To install HQ and its site here: ${cmd('install')}`)
  }
  const from = part.settings.version
  if (!isPublishedVersion(ctx.machine.hostServiceVersion) || !isPublishedVersion(from)) {
    throw new Refusal('conflict', `This host service is a development build, which runs images built on this machine: it is upgraded by building it again, not from published versions. ${NOTHING}`)
  }
  return from
}

/**
 * The host service runs HQ and sites of its own major and minor version; a newer one is refused with how to go on. In a
 * cluster it is never the older one, a fix included: K3s and its rules are the host service's, and move with it.
 */
export function hostServiceBehind(ctx: Context, version: string): boolean {
  const own = ctx.machine.hostServiceVersion
  return compare(version, own) > 0 && (!sameLine(version, own) || !!installationOf(ctx.state).cluster)
}

/** The host service a version needs, in words: `0.3`, or `0.3.2` where its own line is not enough. */
export const hostServiceNeeded = (ctx: Context, version: string): string =>
  (sameLine(version, ctx.machine.hostServiceVersion) ? version : lineOf(version))

/**
 * Refuses an upgrade across a line installed fresh (`installFresh.ts`), with what to do instead. On a 0.1
 * installation the host service has moved to 0.2 by then — a 0.1 host service schedules the upgrade and moves itself
 * first — so it is this rule, in the new host service, that refuses it.
 */
function refuseInstallFresh(who: string, from: string, version: string): void {
  const line = freshLineCrossed(from, version)
  if (!line) return
  throw new Refusal('conflict', `${who} is on ${from}, and ${line} is installed fresh, not upgraded to: what ${from} keeps is not carried into it. ` +
    `Copy out the files worth keeping (a project's Files, workspaces and task files, and the knowledge pages), install ${line} fresh, ` +
    `and copy them back in by hand; the changelog says how. ${NOTHING}`)
}

/**
 * Refuses an upgrade that cannot go ahead, and says the version it starts from. An upgrade to `version` that is
 * under way (cut short by a restart) is let through, to be finished or put back.
 */
export function checkUpgrade(ctx: Context, target: Target, version: string, opts: { hostBehindOk?: boolean } = {}): string {
  refuseWhileRestorePartway(ctx)
  const from = currentVersion(ctx, target)
  const unfinished = upgradeLocked(ctx, target, version)
  if (unfinished) return unfinished.from
  if (anySuspended(ctx)) throw new Refusal('conflict', `Not upgraded: ${suspendedNow(ctx)} ${NOTHING}`)
  const who = whoText(ctx, target, true)
  if (compare(version, from) === 0) throw new Refusal('conflict', `${who} is already on ${version}. ${NOTHING}`)
  if (compare(version, from) < 0) {
    throw new Refusal('conflict', `${who} is on ${from}, newer than ${version}. An upgrade only goes forward; to go back, restore a backup. ${NOTHING}`)
  }
  refuseInstallFresh(who, from, version)
  const hq = installed(ctx).hq
  if (target === 'site' && hq && compare(version, hq.settings.version) > 0) {
    throw new Refusal('conflict', `This site carries HQ, which is on ${hq.settings.version}, so it goes no further than HQ. Upgrade HQ, which upgrades its site with it: ${cmd(`hq upgrade ${version}`)}`)
  }
  if (!opts.hostBehindOk && hostServiceBehind(ctx, version)) {
    throw new Refusal('conflict', `${who === 'HQ' ? 'HQ' : 'The site'} ${version} needs the host service ${hostServiceNeeded(ctx, version)} first; this one is ${ctx.machine.hostServiceVersion}. To get it ready and see how to switch to it: ${cmd(`${target} upgrade ${version}`)}`)
  }
  return from
}
