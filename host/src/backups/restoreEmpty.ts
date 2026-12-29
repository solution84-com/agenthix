/**
 * Restoring onto a new machine, where nothing runs yet (spec §12, adr-0112): `agenthix restore --from`, and what was
 * erased here, from the bin. It checks the key, the namespace and the version before anything changes
 * (`restoreSource.ts`), then writes the settings and secrets, restores each database and folder, and starts HQ and its
 * site. The site is left a note of the backup it came back from, which it gives HQ when it connects, so HQ can say what
 * was lost. One that fails clears away what it wrote (`partway.ts`).
 */
import fs from 'node:fs'
import type { Progress } from '../sockets/lineServer'
import { composeJson, defaultSiteProject, hqPortOf, hqProject, type MachinePaths } from '../compose/projects'
import { withDoor } from '../compose/door'
import { checkImages, fetchImages } from '../images/images'
import { siteImagesWanted, sitePins, siteRefs } from '../images/siteImages'
import { hqImagesWanted, hqPins, hqRefs } from '../images/hqImages'
import { POSTGRES_IMAGE } from '../images/published'
import { installed, type Context, type StoredHq, type StoredSite } from '../service/context'
import { Refusal } from '../owner/results'
import { cmd } from '../cli/words'
import { eachPart, makeSiteData, PART, sources, type Manifest } from './parts'
import { openChecked, type Checked, type SourceRef } from './restoreSource'
import { exclusive } from './take'
import { beginOntoEmpty, clearRestored, endPartway, restorePartway, type RestorePartway } from './partway'
import { consoleProject } from '../compose/console'
import { refuseWhileReceiving } from '../move/record'
import { localHqAddress, type StoredConsole } from '../install/console'
import { installSubnets, type InstallSubnets } from '../compose/subnets'
import { keepAgentSlice, pickAgentSlice } from '../compose/agentSlice'
import { installationOf, readInstallation, recordPorts, type Installation } from '../state/installation'
import { chooseConsolePort, chooseHqPort, type PortChoice } from '../install/ports'
import { checkPorts, restoredPortAsks } from '../install/portCheck'
import { refuseOldEngine } from '../install/dockerEngine'
import { clusterForRestored } from '../install/cluster'

/** The note the site reads from its data folder (core's `SiteRestoreReport`). */
export const RESTORED_NOTE = 'restored.json'

export type RestoreResult = {
  hqAddress: string | null
  siteName: string
  night: string
  takenAt: string
  holds: ('hq' | 'site')[]
  /** Whether HQ answered once it was started again. */
  hqAnswers: boolean
}

async function step<T>(progress: (p: Progress) => void, name: string, work: () => Promise<T>, outcome = 'done'): Promise<T> {
  progress({ event: 'step', step: name })
  const value = await work()
  progress({ event: 'stepDone', outcome })
  return value
}

/**
 * `agenthix restore --from` on a machine where nothing runs yet. Its ports are this machine's: chosen here, from
 * `ports`, what was recorded or the defaults, never from the backup.
 */
export function restoreOnNewMachine(ctx: Context, ref: SourceRef, key: string, progress: (p: Progress) => void, ports: PortChoice = {}): Promise<RestoreResult> {
  return exclusive(ctx, 'restore', async () => {
    refuseWhereSomethingRuns(ctx)
    // The CLI checked the key already, and said so; checked again here, before anything changes.
    const checked = await openChecked(ctx, ref, key)
    if (restorePartway(ctx)) await step(progress, 'Clearing away the restore that stopped partway', () => clearRestored(ctx))
    return apply(ctx, checked, progress, ports, ref.kind === 'machine')
  })
}

/** Where a fleet admin restores an earlier night of what runs on a machine: its page under Backups. */
export function restoreDoor(ctx: Context, hq: boolean): string {
  return `in the Fleet Console, Backups › ${hq ? 'HQ' : ctx.machine.name}, Restore… beside the night. It backs up the current state first`
}

/**
 * On a machine that already runs HQ or a site, a restore from a folder is refused: going back to an earlier night is
 * a fleet admin's, from the Fleet Console. A machine admin has no command for it.
 */
export function refuseWhereSomethingRuns(ctx: Context): void {
  refuseWhileReceiving(ctx)
  const here = installed(ctx)
  const partway = restorePartway(ctx)
  // Nothing ran here before that restore, and nothing of it was started: the next one clears it away.
  if (partway) return
  if (here.hq) {
    throw new Refusal('already_installed', `Not restored: HQ already runs on ${ctx.machine.name}. To go back to an earlier night, a fleet admin restores it ${restoreDoor(ctx, true)}.`)
  }
  if (here.site) {
    throw new Refusal('already_installed', `Not restored: the site ${here.site.settings.name} already runs on ${ctx.machine.name}. To go back to an earlier night, a fleet admin restores it ${restoreDoor(ctx, false)}.`)
  }
}

async function apply(
  ctx: Context, { header, manifest, records }: Checked, progress: (p: Progress) => void,
  /** `erased`: it brings back what was erased here. */
  ports: PortChoice, erased: boolean,
): Promise<RestoreResult> {
  let ontoEmpty: RestorePartway | null = null
  try {
    if (!manifest.hq) {
      throw new Refusal('conflict', `This is a backup of the site ${manifest.site.name}. It comes back as the same site only with a code from Restore from a backup… in the Fleet Console: ${cmd('restore --from <folder or file> <hq address> <code>')}`)
    }
    await refuseOldEngine(ctx, manifest.hq.version, 'restore')
    // Chosen before anything is fetched.
    const recorded = readInstallation(ctx.state)?.ports ?? { hq: null, console: null }
    const chosen = {
      hq: chooseHqPort(manifest.hq.address, ports.hqPort, recorded.hq),
      console: manifest.console ? chooseConsolePort(ports.consolePort, recorded.console) : recorded.console,
    }
    await checkPorts(ctx, restoredPortAsks(manifest.hq.address, chosen, !!manifest.console))
    if (ctx.figuresWarning) throw new Refusal('failed', ctx.figuresWarning)
    const paths = await ctx.machinePaths()
    if (!paths) throw new Refusal('failed', 'The host service cannot find its state folder on this machine, so it cannot restore.')
    const agentSlice = await pickAgentSlice(ctx)
    const pinned = await step(progress, 'Checking the images are signed', () => images(ctx, manifest))
    const { hq, site } = pinned
    await clusterForRestored(ctx, site.version, paths, progress)
    const fleetConsole = pinned.console
    ontoEmpty = beginOntoEmpty(ctx, erased)
    const written = await step(progress, 'Writing HQ\'s and the site\'s settings and secrets', async () => {
      keepAgentSlice(ctx.state, agentSlice)
      const installation = recordPorts(ctx.state, chosen)
      return writeSettings(ctx, manifest, hq, site, paths, header.takenAt, await installSubnets(ctx), installation)
    })
    // Compose makes HQ's storage volume (and the databases'), so that it carries the labels `compose down -v`
    // removes by; a volume made by `docker volume create` or by the first mount would be left behind.
    await step(progress, 'Starting the databases', async () => {
      await ctx.backupIO.createProject(written.hq.project, written.hq.file)
      await ctx.backupIO.createProject(written.site.project, written.site.file)
      await ctx.backupIO.startServices(written.hq.project, written.hq.file, ['hq-db'])
      await ctx.backupIO.startServices(written.site.project, written.site.file, ['site-db'])
      if (fleetConsole) await ctx.backupIO.createProject(ctx.names.consoleProject, writeConsole(ctx, fleetConsole, manifest, await installSubnets(ctx)))
    })
    const src = sources(ctx.names, paths)
    makeSiteData(ctx)
    const labels: Record<string, string> = {
      [PART.hqDatabase]: "Restoring HQ's database",
      [PART.hqStorage]: "Restoring HQ's storage folder",
      [PART.siteDatabase]: "Restoring the site's database",
      [PART.siteData]: "Restoring the site's workspaces",
      [PART.consoleState]: "Restoring the Fleet Console's keys",
    }
    await eachPart(records, async (name, bytes) => {
      const label = labels[name]
      if (!label) return
      await step(progress, label, async () => {
        if (name === PART.hqDatabase || name === PART.siteDatabase) {
          await ctx.backupIO.restoreDatabase(src[name].container, src[name].database, bytes)
        } else if (name !== PART.consoleState || fleetConsole) {
          await ctx.backupIO.writeFolder(src[name as typeof PART.hqStorage | typeof PART.siteData | typeof PART.consoleState], bytes)
        }
      })
    })
    fs.writeFileSync(ctx.state.path('site', 'data', RESTORED_NOTE), `${JSON.stringify({ night: header.night, takenAt: header.takenAt })}\n`, { mode: 0o644 })
    endPartway(ctx)
    const hqAnswers = await step(progress, 'Starting HQ and the site', async () => {
      await ctx.docker.composeUp(written.hq.project, written.hq.file)
      await ctx.docker.composeUp(written.site.project, written.site.file)
      if (fleetConsole) await ctx.docker.composeUp(ctx.names.consoleProject, ctx.state.path('console', 'compose.json'))
      return waitForHq(ctx)
    })
    return { hqAddress: hq.address, siteName: site.name, night: header.night, takenAt: header.takenAt, holds: header.holds, hqAnswers }
  } catch (err) {
    await records.return(undefined)
    if (!ontoEmpty && err instanceof Refusal) throw err
    const why = `The restore stopped partway: ${(err instanceof Error ? err.message : String(err)).replace(/\.?$/, '.')}`
    // Everything is back once the record is gone; only the start failed.
    if (ontoEmpty && restorePartway(ctx)) throw new Refusal('failed', `${why} ${await clearedAfter(ctx, ontoEmpty)}`)
    throw new Refusal('failed', `${why} See how the machine is: ${cmd('status')}`)
  }
}

/** Clears away what a failed restore onto an empty machine wrote, and says how to go on. */
async function clearedAfter(ctx: Context, wrote: RestorePartway): Promise<string> {
  try {
    await clearRestored(ctx, wrote)
    return `What it had written on ${ctx.machine.name} was cleared away, and the backup is as it was. Once the cause is gone, run the same restore again.`
  } catch (err) {
    return `What it had written on ${ctx.machine.name} could not all be cleared away (${err instanceof Error ? err.message : String(err)}). Once the cause is gone, run the same restore again: it clears that first.`
  }
}

/** The images of the backup's version, each checked and fetched as install does. */
async function images(ctx: Context, m: Manifest): Promise<{ hq: StoredHq; site: StoredSite; console: StoredConsole | null }> {
  const hq = m.hq!
  const { pins } = await checkImages(ctx, [
    ...hqImagesWanted(hq.version),
    ...siteImagesWanted(m.site.version),
    ...(m.console ? [{ part: 'console' as const, version: m.console.version }] : []),
  ])
  await fetchImages(ctx, [POSTGRES_IMAGE, ...hqRefs(pins, hq.version), ...siteRefs(pins, m.site.version), ...(m.console ? [pins.console!] : [])])
  const fleetConsole = m.console ? { ...m.console, images: { console: pins.console } } : null
  return {
    hq: { ...hq, images: hqPins(pins) },
    site: { ...m.site, images: sitePins(pins) },
    console: fleetConsole,
  }
}

/** The Fleet Console beside the restored HQ, at HQ's local listener, admitted by the restored pairing secret. */
function writeConsole(ctx: Context, fleetConsole: StoredConsole, m: Manifest, subnets: InstallSubnets): string {
  const installation = installationOf(ctx.state)
  const settings: StoredConsole = { ...fleetConsole, hqAddress: localHqAddress(hqPortOf(installation)), onHqMachine: true }
  ctx.state.writeJson(['console', 'settings.json'], settings)
  const project = consoleProject(ctx.names, settings, ctx.machine.name, { pairingSecret: m.secrets.consolePairingSecret }, subnets, installation)
  return ctx.state.writePrivate(['console', 'compose.json'], composeJson(project))
}

function writeSettings(
  ctx: Context, m: Manifest, hq: StoredHq, site: StoredSite, paths: MachinePaths, takenAt: string, subnets: InstallSubnets, installation: Installation,
) {
  ctx.state.writeJson(['secrets.json'], m.secrets)
  ctx.state.writeJson(['hq', 'settings.json'], hq)
  ctx.state.writeJson(['site', 'settings.json'], site)
  // The next install or upgrade writes it again without `restoredFrom`, once the sites have long reconnected.
  const project = withDoor(hqProject(ctx.names, hq, m.secrets, ctx.machine.name, subnets, installation), { restoredFrom: takenAt })
  ctx.state.writePrivate(['hq', 'compose.json'], composeJson(project))
  ctx.state.writePrivate(['site', 'compose.json'], composeJson(defaultSiteProject(ctx.names, site, m.secrets, paths, subnets, installation)))
  const now = installed(ctx)
  return { hq: now.hq!, site: now.site! }
}

async function waitForHq(ctx: Context): Promise<boolean> {
  const until = ctx.now().getTime() + ctx.waits.hqMs
  for (;;) {
    if (await ctx.hqControl.status()) return true
    if (ctx.now().getTime() >= until) return false
    await ctx.sleep(ctx.waits.pollMs)
  }
}

/** For hq's move to a new machine, which restores the same way but starts nothing until it takes over (move/restoreHq.ts). */
export { images as restoreImages, writeConsole as writeRestoredConsole }
