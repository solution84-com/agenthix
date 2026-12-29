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

/** `erased`: it brings back what was erased here. `secrets`, `console`: what this machine had of the files a restore writes over. */
export type RestorePartway = { at: string; erased: boolean; secrets: unknown; console: boolean }

/** As `status` tells it: never the secrets that the record keeps. */
export type RestorePartwayStatus = { erased: boolean }

export const restorePartway = (ctx: Context) => ctx.state.readJson(...FILE) as RestorePartway | null

export function restorePartwayStatus(ctx: Context): RestorePartwayStatus | null {
  const r = restorePartway(ctx)
  return r && { erased: r.erased }
}

export function beginOntoEmpty(ctx: Context, erased: boolean): RestorePartway {
  const record: RestorePartway = { at: ctx.now().toISOString(), erased, secrets: ctx.state.readJson('secrets.json'), console: consoleHere(ctx) !== null }
  ctx.state.writeJson(FILE, record)
  return record
}

export const endPartway = (ctx: Context) => fs.rmSync(ctx.state.path(...FILE), { force: true })

/** What starts a restore onto an empty machine again. */
export const againCommand = (r: { erased: boolean }) => (r.erased ? cmd('hq restore') : cmd('restore --from <folder or file>'))

/** For whatever would use, start or back up what is here, while it is half of a restore. */
export function refuseWhileRestorePartway(ctx: Context): void {
  const r = restorePartway(ctx)
  if (!r) return
  throw new Refusal('conflict', `A restore onto ${ctx.machine.name} stopped partway, so what is here is not whole. Run the restore again first, which clears it away: ${againCommand(r)} Nothing was changed.`)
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
