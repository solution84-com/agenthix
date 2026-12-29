/**
 * A lost site restored onto this machine from its backup (adr-0119, spec §12): the backup the machine admin chose here
 * and opened with the key they typed here, once a fleet admin confirmed this machine with a code for restoring that
 * site. Before anything is written, HQ is asked whether the site may come back here; then the site's database,
 * workspaces and the master key its stored secrets are sealed with are written back, its credential is renewed at
 * HQ — from then on the backup's credential, and the machine it ran on, are refused — and only then is it started.
 * Whatever fails before HQ renewed the credential is taken away again, so the machine is left as it was. Once HQ
 * renewed it, the credential made here is the only one HQ accepts for the site: if the site then does not start, it
 * is kept — its data, settings and credential — and recorded as suspended, so resuming it starts it.
 * An erased site comes back from its own machine's bin the same way, but without a code or a new credential.
 */
import fs from 'node:fs'
import { parseSiteName, type JoinRestoreClaim } from '@agenthix/core'
import type { Progress } from '../sockets/lineServer'
import { composeJson, type MachinePaths } from '../compose/projects'
import { checkImages, fetchImages } from '../images/images'
import { siteImagesWanted, sitePins, siteRefs } from '../images/siteImages'
import { POSTGRES_IMAGE } from '../images/published'
import { installed, type Context, type StoredSite } from '../service/context'
import { Refusal } from '../owner/results'
import { installSecrets } from '../state/secrets'
import { keepSiteCredential, makeSiteCredential, siteComposeProject } from '../install/siteCompose'
import { readPin, type ConsolePin } from '../link/pin'
import { eachPart, makeSiteData, PART, sources, type Manifest } from './parts'
import { RESTORED_NOTE, refuseWhereSomethingRuns, type RestoreResult } from './restoreEmpty'
import { beforeAgain, beginOntoEmpty, clearedAfter, clearRestored, endPartway, restorePartway, type RestorePartway } from './partway'
import { openChecked, type Checked, type SourceRef } from './restoreSource'
import { renewAtHq } from './renewal'
import { exclusive } from './take'
import { clusterForRestored } from '../install/cluster'
import { cmd } from '../cli/words'
import { suspend } from '../lifecycle/suspend'
import { installSubnets } from '../compose/subnets'
import { keepAgentSlice, pickAgentSlice } from '../compose/agentSlice'

export type RestoredSite = {
  backupId: string
  sizeBytes: number
  siteName: string
  night: string
  takenAt: string
  /** HQ's id for the site, as HQ answered the renewal. */
  executionSiteId: string
}

export type JoinedSource = { ref: SourceRef; key: string; claim: JoinRestoreClaim; sizeBytes: number }

const ANEW = 'A fleet admin adds a site anew, in the Fleet Console. The backup of this one stays here until its date.'

async function step<T>(progress: (p: Progress) => void, name: string, work: () => Promise<T>, outcome = 'done'): Promise<T> {
  progress({ event: 'step', step: name })
  const value = await work()
  progress({ event: 'stepDone', outcome })
  return value
}

/** What a backup must be for a lost site to come back from it; throws in words, before anything is written. */
export function checkRestorable(ctx: Context, { header, manifest }: Pick<Checked, 'header' | 'manifest'>): void {
  if (header.holds.includes('hq')) {
    throw new Refusal('conflict', `This backup holds HQ and its site ${header.siteName}. HQ's machine is restored without a code, on a machine where nothing runs: ${cmd('restore --from <folder or file>')}`)
  }
  if (!manifest.site.hqUrl || !manifest.siteCredential) {
    throw new Refusal('conflict', `This backup of ${header.siteName} does not carry the site's credential, so the site cannot come back from it as itself. Use a backup taken since this host service's version, or add a site anew in the Fleet Console.`)
  }
}

/** The images of the site's version, checked and fetched, and the machine's cluster where the site runs in one. */
async function prepared(ctx: Context, manifest: Manifest, paths: MachinePaths, progress: (p: Progress) => void) {
  const agentSlice = await pickAgentSlice(ctx)
  const { pins } = await step(progress, 'Checking the images are signed', async () => {
    const checked = await checkImages(ctx, siteImagesWanted(manifest.site.version))
    await fetchImages(ctx, [POSTGRES_IMAGE, ...siteRefs(checked.pins, manifest.site.version)])
    return checked
  }, 'passes')
  await clusterForRestored(ctx, manifest.site.version, paths, progress)
  return { agentSlice, pins }
}

/** Refuses where the machine cannot take the site; else its paths. */
async function pathsHere(ctx: Context): Promise<MachinePaths> {
  if (ctx.figuresWarning) throw new Refusal('failed', ctx.figuresWarning)
  const paths = await ctx.machinePaths()
  if (!paths) throw new Refusal('failed', 'The host service cannot find its state folder on this machine, so it cannot restore.')
  return paths
}

/** With the site's credential, once there is one; without it the compose file starts nothing connected. */
async function writeCompose(ctx: Context, site: StoredSite, paths: MachinePaths): Promise<void> {
  ctx.state.writePrivate(['site', 'compose.json'], composeJson(siteComposeProject(ctx.state, ctx.names, site, installSecrets(ctx.state), paths, await installSubnets(ctx))))
}

/** Writes the site back, with only its database started. */
async function writeBack(ctx: Context, { header, manifest, records }: Checked, site: StoredSite, paths: MachinePaths, agentSlice: string, progress: (p: Progress) => void) {
  keepAgentSlice(ctx.state, agentSlice)
  // The site's stored secrets are sealed with its master key: it comes with the site. The rest are this machine's.
  ctx.state.writeJson(['secrets.json'], { ...installSecrets(ctx.state), siteMasterKey: manifest.secrets.siteMasterKey })
  ctx.state.writeJson(['site', 'settings.json'], site)
  await writeCompose(ctx, site, paths)
  const here = installed(ctx).site!
  await step(progress, "Starting the site's database", async () => {
    await ctx.backupIO.createProject(here.project, here.file)
    await ctx.backupIO.startServices(here.project, here.file, ['site-db'])
  })
  makeSiteData(ctx)
  const src = sources(ctx.names, paths)
  await eachPart(records, async (name, bytes) => {
    if (name === PART.siteDatabase) await step(progress, "Restoring the site's database", () => ctx.backupIO.restoreDatabase(src[name].container, src[name].database, bytes))
    else if (name === PART.siteData) await step(progress, "Restoring the site's workspaces", () => ctx.backupIO.writeFolder(src[name], bytes))
  })
  fs.writeFileSync(ctx.state.path('site', 'data', RESTORED_NOTE), `${JSON.stringify({ night: header.night, takenAt: header.takenAt })}\n`, { mode: 0o644 })
  return here
}

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err)).replace(/\.?$/, '.')

/**
 * A site erased from this machine, back from the bin. HQ kept it as it was, so it comes back as the same site, with the
 * credential it had. No code is asked for, since it only ever comes from this machine's own bin.
 */
export function restoreErasedSite(ctx: Context, name: string, progress: (p: Progress) => void): Promise<RestoreResult> {
  return exclusive(ctx, 'restore', async () => {
    refuseWhereSomethingRuns(ctx)
    const checked = await openChecked(ctx, { kind: 'machine', name })
    const { header, manifest, records } = checked
    let wrote: RestorePartway | null = null
    try {
      if (restorePartway(ctx)) await step(progress, 'Clearing away the restore that stopped partway', () => clearRestored(ctx))
      const credential = manifest.siteCredential
      if (!manifest.site.hqUrl || !credential) {
        throw new Refusal('conflict', `Not restored: ${header.siteName} had left HQ before it was erased, so it cannot come back as itself. Nothing was changed. ${ANEW}`)
      }
      const paths = await pathsHere(ctx)
      // HQ may have a new address since. A machine connected again since then may answer to another HQ.
      const pin = readPin(ctx.state)
      const known = pin && pin.pinnedAt <= header.takenAt ? pin : null
      const hqUrl = known?.hqAddress ?? manifest.site.hqUrl
      if (known) {
        const asked = await renewAtHq(ctx, { hqAddress: hqUrl, machineCredential: known.machineCredential, backupCredential: credential, check: true })
        if ('unknownSite' in asked && asked.unknownSite) {
          throw new Refusal('conflict', `Not restored: HQ no longer knows ${header.siteName}. A fleet admin removed it, or it was restored on another machine. Nothing was changed. ${ANEW}`)
        }
      }
      const { agentSlice, pins } = await prepared(ctx, manifest, paths, progress)
      const site: StoredSite = { ...manifest.site, images: sitePins(pins), hqUrl }
      wrote = beginOntoEmpty(ctx, true, true)
      const here = await writeBack(ctx, checked, site, paths, agentSlice, progress)
      keepSiteCredential(ctx.state, credential, ctx.now())
      await writeCompose(ctx, site, paths)
      endPartway(ctx)
      await step(progress, `Starting the site ${site.name}`, () => ctx.docker.composeUp(here.project, here.file), 'running')
      return { hqAddress: null, siteName: site.name, night: header.night, takenAt: header.takenAt, holds: header.holds, hqAnswers: false }
    } catch (err) {
      await records.return(undefined)
      if (!wrote && err instanceof Refusal) throw err
      if (wrote && !restorePartway(ctx)) {
        await suspend(ctx, 'site').catch(() => {})
        throw new Refusal('failed', `The site ${header.siteName} is restored on ${ctx.machine.name}, but it did not start: ${reason(err)} To start it: ${cmd('site resume')}`)
      }
      throw new Refusal('failed', `The restore stopped partway: ${reason(err)} ${wrote ? await clearedAfter(ctx, wrote) : 'Nothing was changed.'}`)
    }
  })
}

export function restoreJoinedSite(ctx: Context, source: JoinedSource, pin: ConsolePin, progress: (p: Progress) => void): Promise<RestoredSite> {
  return exclusive(ctx, 'restore', async () => {
    refuseWhereSomethingRuns(ctx)
    const checked = await step(progress, 'Checking the key', () => openChecked(ctx, source.ref, source.key), 'passes')
    const { header, manifest, records } = checked
    await clearRestored(ctx).catch(async (err: unknown) => { await records.return(undefined); throw err })
    let wrote: RestorePartway | null = null
    let renewedAs: string | null = null
    try {
      checkRestorable(ctx, checked)
      // The backup the machine said it restores when it joined, under its binding; a file swapped since is refused.
      if (header.siteName !== source.claim.siteName || header.takenAt !== source.claim.takenAt) {
        throw new Refusal('conflict', `The backup at that path is no longer the one this machine said it restores (${source.claim.siteName}, taken ${source.claim.takenAt}). Nothing was changed.`)
      }
      const paths = await pathsHere(ctx)
      const backupCredential = manifest.siteCredential!
      const renewal = { hqAddress: pin.hqAddress, machineCredential: pin.machineCredential, backupCredential }

      await step(progress, `Asking HQ whether ${header.siteName} can come back here`, async () => {
        const asked = await renewAtHq(ctx, { ...renewal, check: true })
        if (!asked.ok) throw new Refusal('refused' in asked ? 'conflict' : 'failed', `Not restored: ${'refused' in asked ? asked.refused : asked.unknown}. Nothing was changed.`)
      }, 'yes')

      const { agentSlice, pins } = await prepared(ctx, manifest, paths, progress)
      const site: StoredSite = { ...manifest.site, images: sitePins(pins), hqUrl: pin.hqAddress }
      wrote = beginOntoEmpty(ctx, false, true)
      const here = await writeBack(ctx, checked, site, paths, agentSlice, progress)

      const { credential } = makeSiteCredential(ctx.state, ctx.now())
      const renewed = await step(progress, "Renewing the site's credential at HQ", async () => {
        const r = await renewAtHq(ctx, { ...renewal, newCredential: credential })
        if (r.ok) return r.renewed
        throw new Refusal('refused' in r ? 'conflict' : 'failed', 'refused' in r
          ? `Not restored: ${r.refused}.`
          : `Not restored: ${r.unknown}. Run the restore again once HQ answers; if HQ took the new credential before its answer was lost, the site can no longer come back from this backup, and a fleet admin removes it and adds a site anew.`)
      }, 'renewed')
      // HQ's name for it, which may have changed since the backup.
      site.name = parseSiteName(renewed.siteName) ?? site.name
      renewedAs = site.name
      // From here on this machine holds the only credential HQ accepts for the site, so no restore clears it away.
      endPartway(ctx)
      ctx.state.writeJson(['site', 'settings.json'], site)

      await step(progress, `Starting the site ${site.name}`, async () => {
        await writeCompose(ctx, site, paths)
        await ctx.docker.composeUp(here.project, here.file)
      }, 'running')
      return { backupId: header.id, sizeBytes: source.sizeBytes, siteName: site.name, night: header.night, takenAt: header.takenAt, executionSiteId: renewed.executionSiteId }
    } catch (err) {
      await records.return(undefined)
      if (renewedAs) {
        await suspend(ctx, 'site').catch(() => {})
        const why = err instanceof Error ? err.message : String(err)
        throw new Refusal('failed', `The site ${renewedAs} is restored on ${ctx.machine.name} and HQ renewed its credential, but it did not start: ${why} Its data, settings and new credential are kept here. To start it: ${cmd('site resume')}`)
      }
      if (!wrote && err instanceof Refusal) throw err
      const why = err instanceof Refusal ? err.message : `The restore stopped partway: ${reason(err)}`
      const left = wrote ? await clearRestored(ctx, wrote).then(() => null, reason) : null
      throw new Refusal(err instanceof Refusal ? err.code : 'failed', left
        ? `${why} What it had written on ${ctx.machine.name} could not all be cleared away: ${left} The next restore clears that first.${beforeAgain(wrote!)}`
        : `${why} Nothing is left on ${ctx.machine.name}.`)
    }
  })
}
