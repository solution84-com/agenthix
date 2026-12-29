/**
 * What runs HQ and its site on this machine: their settings and compose projects written together, and either of them,
 * or only their databases, started and stopped.
 */
import type { HostTarget } from '@agenthix/core'
import { composeJson, hqProject, type MachinePaths } from './projects'
import { withDoor, type StartAs } from './door'
import { installSubnets } from './subnets'
import { siteComposeProject } from '../install/siteCompose'
import { installed, type Context, type StoredHq, type StoredSite } from '../service/context'
import { installationOf } from '../state/installation'
import { installSecrets } from '../state/secrets'

/** HQ's (only when it is given) and the site's compose files, as `writeProjects` would write them; throws when one cannot be. */
export async function composeFiles(ctx: Context, hq: StoredHq | null, site: StoredSite, paths: MachinePaths, as: StartAs = {}): Promise<{ hq: string | null; site: string }> {
  const secrets = installSecrets(ctx.state)
  const subnets = await installSubnets(ctx)
  return {
    hq: hq ? composeJson(withDoor(hqProject(ctx.names, hq, secrets, ctx.machine.name, subnets, installationOf(ctx.state)), as)) : null,
    site: composeJson(withDoor(siteComposeProject(ctx.state, ctx.names, site, secrets, paths, subnets), as)),
  }
}

/**
 * Writes HQ's and the site's settings and compose projects as given; HQ's only when it is given. Both files are made
 * before anything is written, so one that cannot be leaves the settings as they were.
 */
export async function writeProjects(ctx: Context, hq: StoredHq | null, site: StoredSite, paths: MachinePaths, as: StartAs = {}): Promise<void> {
  const files = await composeFiles(ctx, hq, site, paths, as)
  if (hq && files.hq) {
    ctx.state.writeJson(['hq', 'settings.json'], hq)
    ctx.state.writePrivate(['hq', 'compose.json'], files.hq)
  }
  ctx.state.writeJson(['site', 'settings.json'], site)
  ctx.state.writePrivate(['site', 'compose.json'], files.site)
}

/** Stops the site, and HQ too when it is HQ's. The agents a site started go on: it comes back to them. */
export async function stopTarget(ctx: Context, target: HostTarget): Promise<void> {
  const here = installed(ctx)
  if (here.site) await ctx.docker.composeStop(here.site.project, here.site.file)
  if (target === 'hq' && here.hq) await ctx.docker.composeStop(here.hq.project, here.hq.file)
}

/** Stops everything that writes: the agents too, on every machine of the site. */
export async function stopEverything(ctx: Context, target: HostTarget): Promise<void> {
  const here = installed(ctx)
  if (here.site) await ctx.docker.stopSite(here.site, ctx.names.agentsProject)
  if (target === 'hq' && here.hq) await ctx.docker.composeStop(here.hq.project, here.hq.file)
}

/** HQ first, so its site finds it. */
export async function startTarget(ctx: Context, target: HostTarget): Promise<void> {
  const here = installed(ctx)
  if (target === 'hq' && here.hq) await ctx.docker.composeUp(here.hq.project, here.hq.file)
  if (here.site) await ctx.docker.composeUp(here.site.project, here.site.file)
}

/** Only the databases, for a backup to be read from or written into. */
export async function startDatabases(ctx: Context, target: HostTarget): Promise<void> {
  const here = installed(ctx)
  if (target === 'hq' && here.hq) await ctx.backupIO.startServices(here.hq.project, here.hq.file, ['hq-db'])
  if (here.site) await ctx.backupIO.startServices(here.site.project, here.site.file, ['site-db'])
}
