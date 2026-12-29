/**
 * A restore onto a machine that ran nothing, written down before it changes anything, so that one cut short (a failure, a
 * crash, the machine restarted) is never taken for an installation. What it wrote is cleared away, by itself as it fails
 * or by the next restore. The record goes once everything is restored and before anything is started, so data that
 * people have used is never taken for half a restore. A restore over what runs here is the lock's (`lifecycle/lock.ts`).
 */
import fs from 'node:fs'
import { consoleHere } from '../install/console'
import { cmd } from '../cli/words'
import { deleteSiteFolder } from '../lifecycle/siteFolder'
import { Refusal } from '../owner/results'
import { installed, type Context } from '../service/context'

const FILE = ['restore', 'partway.json']

/** `erased`: it brings back what was erased here. `site`: a site alone, without HQ. `secrets`, `console`: what this machine had of the files a restore writes over. */
export type RestorePartway = { at: string; erased: boolean; site?: true; secrets: unknown; console: boolean }

/** As `status` tells it: never the secrets that the record keeps. */
export type RestorePartwayStatus = Pick<RestorePartway, 'erased' | 'site'>

export const restorePartway = (ctx: Context) => ctx.state.readJson(...FILE) as RestorePartway | null

export function restorePartwayStatus(ctx: Context): RestorePartwayStatus | null {
  const r = restorePartway(ctx)
  return r && { erased: r.erased, ...(r.site ? { site: true } : {}) }
}

export function beginOntoEmpty(ctx: Context, erased: boolean, site = false): RestorePartway {
  const record: RestorePartway = { at: ctx.now().toISOString(), erased, ...(site ? { site: true } : {}), secrets: ctx.state.readJson('secrets.json'), console: consoleHere(ctx) !== null }
  ctx.state.writeJson(FILE, record)
  return record
}

export const endPartway = (ctx: Context) => fs.rmSync(ctx.state.path(...FILE), { force: true })

/** What starts a restore onto an empty machine again. */
export function againCommand(r: RestorePartwayStatus): string {
  if (r.erased) return cmd(r.site ? 'site restore' : 'hq restore')
  return cmd(r.site ? 'restore --from <folder or file> <hq address> <code>' : 'restore --from <folder or file>')
}

/** What must come before that: a lost site's code was used, and this machine already answers the Fleet Console. */
export const beforeAgain = (r: RestorePartwayStatus) => (r.site && !r.erased
  ? ` It takes a new code from Restore from a backup… in the Fleet Console, and first, on this machine: ${cmd('console disconnect')}.` : '')

/** The other way out, for one that can't be run again. What was erased here would lose its backup with it. */
export const giveUp = (r: RestorePartwayStatus) => (r.erased ? '' : ` To give the restore up instead, uninstall what is here, which leaves the backup as it is: ${cmd('uninstall')}`)

/** For whatever would use, start or back up what is here, while it is half of a restore. */
export function refuseWhileRestorePartway(ctx: Context): void {
  const r = restorePartway(ctx)
  if (!r) return
  throw new Refusal('conflict', `A restore onto ${ctx.machine.name} stopped partway, so what is here is not whole. Run the restore again first, which clears it away.${beforeAgain(r)} The restore: ${againCommand(r)}${giveUp(r)} Nothing was changed.`)
}

/**
 * Clears away what a restore onto an empty machine wrote: containers, databases, workspaces, settings and secrets. Any
 * step that fails leaves the record, and the files Docker needs to try again, so the next restore clears the rest.
 */
export async function clearRestored(ctx: Context, record = restorePartway(ctx)): Promise<void> {
  if (!record) return
  ctx.state.writeJson(FILE, record)
  const down = async (part: { project: string; file: string } | null) => {
    // Without its compose file nothing of it was made yet.
    if (part && fs.existsSync(part.file)) await ctx.docker.composeDownWithVolumes(part.project, part.file)
  }
  const { hq, site } = installed(ctx)
  if (!record.console) await down(consoleHere(ctx))
  await down(site)
  if (site) await ctx.docker.removeGroup(ctx.names.agentsProject)
  await down(hq)
  deleteSiteFolder(ctx)
  for (const part of record.console ? ['hq'] : ['hq', 'console']) fs.rmSync(ctx.state.path(part), { recursive: true, force: true })
  if (record.secrets) ctx.state.writeJson(['secrets.json'], record.secrets)
  else fs.rmSync(ctx.state.path('secrets.json'), { force: true })
  endPartway(ctx)
}

/** Clears away what a failed restore onto an empty machine wrote, and says how to go on. */
export async function clearedAfter(ctx: Context, wrote: RestorePartway): Promise<string> {
  try {
    await clearRestored(ctx, wrote)
    return `What it had written on ${ctx.machine.name} was cleared away, and the backup is as it was. Once the cause is gone, run the same restore again.`
  } catch (err) {
    return `What it had written on ${ctx.machine.name} could not all be cleared away (${err instanceof Error ? err.message : String(err)}). Once the cause is gone, run the same restore again: it clears that first.${beforeAgain(wrote)}`
  }
}
