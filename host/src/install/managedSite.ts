/**
 * The site a Fleet Console starts on a machine it just connected (host-management spec §6, step 5), asked for as a
 * signed `install` of the site. The host service makes the site's credential itself and answers only its hash, which
 * the Fleet Console registers with HQ: the credential never leaves the machine. Asked again — after the machine was
 * disconnected and connected anew — it starts the same site, its data kept, with a new credential, since HQ forgot
 * the old one when the site was removed. It has the name the fleet admin gave it, and this
 * machine's without one.
 */
import type { Progress } from '../sockets/lineServer'
import { composeJson } from '../compose/projects'
import { checkImages, fetchImages } from '../images/images'
import { siteImagesWanted, sitePins, siteRefs } from '../images/siteImages'
import { POSTGRES_IMAGE } from '../images/published'
import { installSecrets } from '../state/secrets'
import { installed, type Context, type StoredSite } from '../service/context'
import { Refusal } from '../owner/results'
import { product } from '../cli/words'
import type { ConsolePin } from '../link/pin'
import { makeSiteCredential, siteComposeProject } from './siteCompose'
import { installSubnets } from '../compose/subnets'
import { keepAgentSlice, pickAgentSlice } from '../compose/agentSlice'
import { kernelStep } from './landlock'
import { mayTakeSite } from '../cluster/held'
import { clusterStep } from './cluster'
import { refuseWhileRestorePartway } from '../backups/partway'
import { installationOf } from '../state/installation'

let busy = false

export async function installManagedSite(
  ctx: Context, request: { version: string; name?: string }, pin: ConsolePin, progress: (p: Progress) => void,
): Promise<{ state: 'started'; credentialHash: string }> {
  if (busy) throw new Refusal('busy', 'The site is already being started on this machine.')
  busy = true
  try {
    return await run(ctx, request, pin, progress)
  } finally {
    busy = false
  }
}

async function run(ctx: Context, request: { version: string; name?: string }, pin: ConsolePin, progress: (p: Progress) => void) {
  refuseWhileRestorePartway(ctx)
  const here = installed(ctx)
  if (here.hq || pin.local) {
    throw new Refusal('conflict', `${ctx.machine.name} runs HQ, whose own site is connected by configuration; it takes no other.`)
  }
  await mayTakeSite(ctx)
  if (request.version !== ctx.machine.hostServiceVersion) {
    throw new Refusal('conflict', `This host service installs version ${ctx.machine.hostServiceVersion}, not ${request.version}.`)
  }
  if (ctx.figuresWarning) throw new Refusal('failed', ctx.figuresWarning)
  const paths = await ctx.machinePaths()
  if (!paths) throw new Refusal('failed', 'The host service cannot find its state folder on this machine.')
  const agentSlice = await pickAgentSlice(ctx)

  const kept = here.site?.settings
  const version = kept?.version ?? request.version
  progress({ event: 'step', step: `Checking the images are signed by ${product}` })
  const { pins } = await checkImages(ctx, siteImagesWanted(version))
  await fetchImages(ctx, [POSTGRES_IMAGE, ...siteRefs(pins, version)])
  progress({ event: 'stepDone', outcome: 'passes' })
  await kernelStep(ctx, progress, pins.agent!, 'install')
  if (!here.site || installationOf(ctx.state).cluster) await clusterStep(ctx, progress, paths)

  const site: StoredSite = {
    name: request.name ?? kept?.name ?? ctx.machine.name,
    version,
    images: sitePins(pins),
    hqUrl: pin.hqAddress,
    installedAt: kept?.installedAt ?? ctx.now().toISOString(),
  }
  keepAgentSlice(ctx.state, agentSlice)
  const { hash } = makeSiteCredential(ctx.state, ctx.now())
  const secrets = installSecrets(ctx.state)
  ctx.state.writeJson(['site', 'settings.json'], site)
  ctx.state.writePrivate(['site', 'compose.json'], composeJson(siteComposeProject(ctx.state, ctx.names, site, secrets, paths, await installSubnets(ctx))))
  const now = installed(ctx).site!
  await ctx.docker.composeUp(now.project, now.file)
  return { state: 'started' as const, credentialHash: hash }
}
