/**
 * The site's cluster, as a step of an install: K3s on this machine, and the signing check. Before anything of the site is written, so a machine that can't have one is left as it was.
 */
import type { MachinePaths } from '../compose/projects'
import { chooseClusterMachine, installK3s, installSigningCheck } from '../cluster/installCluster'
import { mayStartSite, mayTakeSite } from '../cluster/held'
import { Kubectl } from '../cluster/kubectl'
import { othersFollow } from '../cluster/oneVersion'
import { ownImage } from '../cluster/ownImage'
import { raiseK3s } from '../cluster/raiseK3s'
import { isDevelopmentBuild } from '../images/images'
import { runsInCluster } from '../images/partsOfVersion'
import { Refusal } from '../owner/results'
import { isDockersOwnMachine } from '../protections/machine'
import { clusterRecorded } from '../protections/protections'
import type { Context } from '../service/context'
import type { Progress } from '../sockets/lineServer'
import { installationOf, recordCluster } from '../state/installation'

export async function clusterStep(ctx: Context, progress: (p: Progress) => void, paths: MachinePaths): Promise<void> {
  const machine = ctx.machineItself
  // On a Mac the site runs in Docker, as ADR-0244 says.
  if (!machine || isDockersOwnMachine(await ctx.docker.system())) return
  await mayStartSite(ctx, machine)
  progress({ event: 'step', step: "Setting up this machine for the site's containers (K3s)" })
  const { namespace, cluster } = installationOf(ctx.state)
  const here = await chooseClusterMachine(machine, namespace, cluster)
  recordCluster(ctx.state, here)
  const open = await clusterRecorded()
  if (open) throw new Refusal('failed', open)
  await installK3s(machine, ctx.state, paths.state, namespace, here)
  // A development build runs images built on the machine, which carry no signature, here as in Docker (images/images.ts).
  if (!isDevelopmentBuild(ctx.machine.hostServiceVersion)) {
    await installSigningCheck(new Kubectl(machine), await ownImage(ctx), here, namespace, ctx.names.siteProject)
  }
  progress({ event: 'stepDone', outcome: 'done' })
}

/** With the Site stopped for its upgrade to `version`: the first machine's cluster, then every other machine. Gives those not there yet. */
export async function upgradeCluster(ctx: Context, version: string, paths: MachinePaths): Promise<string[]> {
  const machine = ctx.machineItself
  const { namespace, cluster } = installationOf(ctx.state)
  if (!machine || !cluster) return []
  await raiseK3s(machine, 'k3s', () => installK3s(machine, ctx.state, paths.state, namespace, cluster))
  if (!isDevelopmentBuild(ctx.machine.hostServiceVersion)) {
    await installSigningCheck(new Kubectl(machine), await ownImage(ctx), cluster, namespace, ctx.names.siteProject)
  }
  return othersFollow(ctx, version)
}

/** The same before a site of `version` comes back from a backup on a machine that has none, as an install would. */
export async function clusterForRestored(ctx: Context, version: string, paths: MachinePaths, progress: (p: Progress) => void = () => {}): Promise<void> {
  const { cluster } = installationOf(ctx.state)
  await mayTakeSite(ctx)
  if (runsInCluster(version)) return clusterStep(ctx, progress, paths)
  if (cluster) throw new Refusal('conflict', `This backup's site is version ${version}, which cannot run as this machine's sites do. Restore it on another machine. Nothing was changed.`)
}
