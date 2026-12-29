/**
 * Puts a backup in place of what is on this machine, for a restore over what runs here and for going back to the backup
 * taken before a change. Only while everything is stopped and locked, and once the lock's record says it is being
 * changed: cut short, what is here is half-written.
 */
import type { HostTarget } from '@agenthix/core'
import { settleHere } from '../cluster/raiseK3s'
import { startDatabases, stopEverything, writeProjects } from '../compose/running'
import { installed, type Context, type StoredHq, type StoredSite } from '../service/context'
import type { Step } from '../lifecycle/steps'
import { eachPart, makeSiteData, PART, sources } from './parts'
import type { Checked } from './restoreSource'

const LABEL: Record<string, string> = {
  [PART.hqDatabase]: "Restoring HQ's database",
  [PART.hqStorage]: "Restoring HQ's storage folder",
  [PART.siteDatabase]: "Restoring the site's database",
  [PART.siteData]: "Restoring the site's workspaces",
}

/**
 * `target`: HQ with its site, or the site alone, which stays the same site: it keeps its credential and HQ's address.
 * `images`: the settings to run it by, once its images were checked again; without them, exactly those of the backup.
 * The Fleet Console is left as it is: it is the fleet's, not HQ's, and may be the one that asked.
 */
export async function putInPlace(ctx: Context, { manifest, records }: Checked, target: HostTarget, step: Step, images?: { hq: StoredHq | null; site: StoredSite }): Promise<void> {
  try {
    const paths = await ctx.machinePaths()
    const now = installed(ctx)
    if (!paths || !now.site) throw new Error('the host service cannot find what it is to restore on this machine.')
    // After a crash, or a try that failed, some of it may run.
    await settleHere(ctx)
    await stopEverything(ctx, target)
    const wanted = new Set<string>([PART.siteDatabase, PART.siteData, ...(target === 'hq' ? [PART.hqDatabase, PART.hqStorage] : [])])
    const hq = target === 'hq' ? images?.hq ?? manifest.hq : null
    const site = images?.site ?? manifest.site
    if (target === 'hq') {
      if (!hq) throw new Error('the backup holds no HQ.')
      ctx.state.writeJson(['secrets.json'], manifest.secrets)
    }
    await writeProjects(ctx, hq, target === 'hq' ? site : { ...now.site.settings, version: site.version, images: site.images }, paths, { door: 'closed' })
    // Compose makes the volumes, so that they carry the labels `compose down -v` removes by.
    await step(target === 'hq' ? 'Starting the databases' : "Starting the site's database", async () => {
      const { hq: anHq, site: aSite } = installed(ctx)
      if (target === 'hq' && anHq) await ctx.backupIO.createProject(anHq.project, anHq.file)
      if (aSite) await ctx.backupIO.createProject(aSite.project, aSite.file)
      await startDatabases(ctx, target)
    })
    const src = sources(ctx.names, paths)
    makeSiteData(ctx)
    const missing = new Set(wanted)
    await eachPart(records, async (name, bytes) => {
      if (!wanted.has(name)) return
      await step(LABEL[name], async () => {
        if (name === PART.hqDatabase || name === PART.siteDatabase) await ctx.backupIO.restoreDatabase(src[name].container, src[name].database, bytes)
        else await ctx.backupIO.writeFolder(src[name as typeof PART.hqStorage | typeof PART.siteData], bytes)
      })
      missing.delete(name)
    })
    if (missing.size) throw new Error(`the backup does not hold ${[...missing].join(', ')}.`)
    await ctx.backupIO.flush()
  } finally {
    await records.return(undefined)
  }
}
