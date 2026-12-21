/**
 * `front-door on | off` (host-management spec §6; the CLI board's *front-door*): the host service runs the front
 * door itself, after the person has been told it takes ports 80 and 443. Refused while either port is taken. Its
 * configuration is checked before anything changes, its certificates are checked once it runs, and anything that
 * fails puts the machine back as it was.
 */
import { installationOf } from '../state/installation'
import type { FrontDoorFigures } from '@agenthix/core'
import type { Progress } from '../sockets/lineServer'
import { composeJson, hqProject } from '../compose/projects'
import { fetchImages } from '../images/images'
import { installSecrets } from '../state/secrets'
import { installed, type Context, type StoredHq } from '../service/context'
import { Refusal } from '../owner/results'
import {
  caddyfile, FRONT_DOOR_IMAGE, frontDoorCompose, frontDoorProject, hostOf,
  type FrontDoorSettings,
} from './config'
import { givenCertificateProblem, readGivenCertificate, writeGiven, type GivenCertificate } from './given'
import { machineProbes, type FrontDoorProbes } from './probes'
import { installSubnets } from '../compose/subnets'
import { previewDomainProblem } from '@agenthix/core'
import { checkPreviews } from '../previews/previewChecks'
import { chosenFiles } from '../install/address'
import { findNeighbours } from './neighbours'
import { isDemoInstallation } from '../state/installation'
import { frontDoorCheck, frontDoorSettings } from './check'
import { oneFrontDoorChange, restore, snapshot, step } from './change'

export { frontDoorCheck, frontDoorSettings, type FrontDoorCheck } from './check'
export { oneFrontDoorChange, restore, snapshot, step } from './change'

/** How long a certificate may take: the certificate authority checks the host name over port 80 first. */
const CERTIFICATE_WAIT_MS = 3 * 60_000
const CERTIFICATE_POLL_MS = 5_000
/** A certificate this close to expiry has failed to renew. Caddy renews a month ahead. */
const RENEWAL_LATE_MS = 14 * 24 * 3600_000

const probes = (ctx: Context): FrontDoorProbes => ctx.frontDoorProbes ?? machineProbes

/**
 * `previewsHost`: live apps' preview domain, set with the front door (none keeps the one HQ has). `installations`: the
 * other installations it serves (neighbours.ts); none keeps the ones it served.
 */
export function frontDoorOn(
  ctx: Context, filesHost: string | undefined, progress: (p: Progress) => void, given?: GivenCertificate, previewsHost?: string,
  installations?: string[],
): Promise<{ on: true }> {
  return oneFrontDoorChange(() => turnOn(ctx, filesHost, progress, given, previewsHost, installations))
}

async function turnOn(
  ctx: Context, requestedFiles: string | undefined, progress: (p: Progress) => void, given?: GivenCertificate, previewsHost?: string,
  installations = frontDoorSettings(ctx)?.installations ?? [],
): Promise<{ on: true }> {
  const check = await frontDoorCheck(ctx, requestedFiles, given !== undefined)
  if (check.refusal) throw new Refusal(check.refusal.code, check.refusal.message)
  const found = installed(ctx).hq!
  const hq = found.settings
  const hqHost = hostOf(hq.address)
  const filesHost = check.filesHost

  const hosts = filesHost ? [hqHost, filesHost] : [hqHost]
  if (given) {
    const problem = givenCertificateProblem(given, hosts, ctx.now())
    if (problem) throw new Refusal('malformed', `${problem} Nothing changed.`)
  }
  const previewDomain = given ? null : previewsHost ?? hq.previewDomain ?? null
  if (previewsHost) {
    const problem = previewDomainProblem(previewsHost, { hqHost, filesHost })
    if (problem) throw new Refusal('malformed', `The preview address cannot be ${previewsHost}: ${problem}. Nothing changed.`)
  }
  if (given && installations.length) throw new Refusal('conflict', 'A front door given its certificate serves no other installation. Nothing changed.')
  const neighbours = await findNeighbours(ctx, installations, hosts)
  const extras = { neighbours, demoFilesHost: isDemoInstallation(ctx.state) ? filesHost : null }
  const config = caddyfile(ctx.names, hosts, given !== undefined, previewDomain, extras)
  await step(progress, 'Checking the configuration', async () => {
    // hq-web is Caddy too: it checks the front door's configuration before anything is written or started. It does not
    // hold a given certificate, so what it checks is the configuration without the line that names it.
    const r = await ctx.docker.exec(ctx.names.container('hq-web'), ['caddy', 'validate', '--config', '/dev/stdin', '--adapter', 'caddyfile'], caddyfile(ctx.names, hosts, false, previewDomain, extras))
    if (r.code !== 0) {
      const why = (r.stderr || r.stdout).trim().split('\n').pop() ?? ''
      throw new Refusal('failed', `The front door's configuration does not pass Caddy's check${why ? ` (${why})` : ''}. Nothing changed.`)
    }
    return { value: undefined, outcome: 'passes' }
  })
  if (!(await ctx.docker.imageExists(FRONT_DOOR_IMAGE))) {
    await step(progress, "Fetching the front door's image", async () => {
      await fetchImages(ctx, [FRONT_DOOR_IMAGE])
      return { value: undefined, outcome: 'done' }
    })
  }
  const paths = await ctx.machinePaths()
  if (!paths) throw new Refusal('failed', 'The host service cannot find its state folder on this machine. Nothing changed.')

  const before = frontDoorSettings(ctx)
  const kept = snapshot(ctx)
  const filesOrigin = filesHost ? `https://${filesHost}` : null
  // A host named here is a person's choice, kept as `install --files` and `hq files-address` keep theirs; one Cloud gives is kept by `given`.
  const filesChosen = given ? undefined : requestedFiles && filesHost ? chosenFiles(hq.address, filesHost).filesChosen : hq.filesChosen
  const filesChanged = (hq.filesOrigin ?? null) !== filesOrigin
  const hqChanged = filesChanged || (!given && (hq.previewDomain ?? null) !== previewDomain)
  const project = frontDoorProject(ctx.names)
  const file = ctx.state.path('front-door', 'compose.json')
  const rollBack = async (why: string): Promise<never> => {
    // Stopped by the project just written, before it is put back: once its file is gone, compose cannot find it.
    await ctx.docker.composeStop(project, file).catch(() => {})
    restore(ctx, kept)
    if (hqChanged) await ctx.docker.composeUp(found.project, found.file).catch(() => {})
    if (before?.on) await ctx.docker.composeUp(project, file).catch(() => {})
    const now = before?.on ? 'The front door is back as it was' : 'The front door is off, ports 80 and 443 are free again'
    throw new Refusal('failed', `Rolled back. ${now}, and HQ is as it was. ${why}`)
  }

  if (hqChanged || hq.filesChosen !== filesChosen) {
    const next: StoredHq = { ...hq, filesOrigin, filesChosen, ...(given ? {} : { previewDomain }) }
    ctx.state.writeJson(['hq', 'settings.json'], next)
    ctx.state.writePrivate(['hq', 'compose.json'], composeJson(hqProject(ctx.names, next, installSecrets(ctx.state), ctx.machine.name, await installSubnets(ctx), installationOf(ctx.state))))
  }
  ctx.state.writePrivate(['front-door', 'Caddyfile'], config)
  if (given) writeGiven(ctx.state, given)
  ctx.state.writePrivate(['front-door', 'compose.json'], composeJson(frontDoorCompose(ctx.names, paths, config, installationOf(ctx.state), given?.certificate, neighbours)))
  const settings: FrontDoorSettings = {
    on: true, hosts, since: ctx.now().toISOString(), ...(given ? { given: { filesOrigin } } : {}),
    ...(installations.length ? { installations } : {}),
  }
  ctx.state.writeJson(['front-door', 'settings.json'], settings)

  try {
    if (hqChanged) {
      const what = !filesChanged ? `Giving live apps their address, ${previewDomain}`
        : filesHost ? `Giving files their address, ${filesHost}` : 'Serving files as downloads only'
      await step(progress, what, async () => {
        await ctx.docker.composeUp(found.project, found.file)
        return { value: undefined, outcome: 'done' }
      })
    }
    await step(progress, 'Starting the front door on ports 80 and 443', async () => {
      await ctx.docker.composeUp(project, file)
      return { value: undefined, outcome: 'started' }
    })
  } catch {
    return rollBack('The front door did not start; nothing else on this machine was changed.')
  }

  for (const host of [...hosts, ...neighbours.flatMap(n => n.hosts)]) {
    const cert = await step(progress, `Certificate for ${host}`, async () => {
      const got = await waitForCertificate(ctx, host, given?.certificate)
      return { value: got, outcome: got.ok ? 'obtained' : 'fails' }
    })
    if (!cert.ok) {
      progress({
        event: 'note',
        text: `${host} does not answer here with a certificate (${cert.problem}). Check that it points at ${ctx.machine.name} and that ports 80 and 443 reach ${ctx.machine.name} from the internet.`,
      })
      return rollBack(`Point ${host} at ${ctx.machine.name}, then run this again.`)
    }
  }
  // Live apps' checks never roll the front door back: the Fleet Console shows what each needs.
  if (previewDomain) await checkPreviews(ctx, previewDomain, hqHost, progress)
  return { on: true }
}

async function waitForCertificate(ctx: Context, host: string, given?: string) {
  const until = ctx.now().getTime() + CERTIFICATE_WAIT_MS
  for (;;) {
    const got = await probes(ctx).certificate(host, given)
    if (got.ok || ctx.now().getTime() >= until) return got
    await ctx.sleep(CERTIFICATE_POLL_MS)
  }
}

export async function frontDoorOff(ctx: Context): Promise<{ on: false }> {
  const settings = frontDoorSettings(ctx)
  if (!settings?.on) return { on: false }
  await ctx.docker.composeStop(frontDoorProject(ctx.names), ctx.state.path('front-door', 'compose.json'))
  ctx.state.writeJson(['front-door', 'settings.json'], { ...settings, on: false, since: ctx.now().toISOString() })
  return { on: false }
}

/** The front door among the machine's figures (spec §6): on or off, its earliest certificate expiry, and any renewal problem. */
export async function frontDoorFigures(ctx: Context): Promise<FrontDoorFigures> {
  const settings = frontDoorSettings(ctx)
  if (!settings?.on) return { on: false, certificateExpiresAt: null, renewalProblem: null }
  let earliest: string | null = null
  const problems: string[] = []
  const given = readGivenCertificate(ctx.state) ?? undefined
  for (const host of settings.hosts) {
    const got = await probes(ctx).certificate(host, given)
    if (!got.ok) {
      problems.push(`${host}: ${got.problem}`)
      continue
    }
    if (!earliest || got.expiresAt < earliest) earliest = got.expiresAt
    if (Date.parse(got.expiresAt) - ctx.now().getTime() < RENEWAL_LATE_MS) problems.push(`${host}: its certificate expires on ${got.expiresAt.slice(0, 10)} and has not renewed`)
  }
  return { on: true, certificateExpiresAt: earliest, renewalProblem: problems.length ? problems.join('; ') : null }
}
