/**
 * A Site's machines all run one version (ADR-0240). Its first machine is the one that is upgraded, and says on each of
 * the others, in the cluster, which version they are to run; each of them moves itself there. So the first machine
 * needs no way in to the others: the most it can do is name a version, and a machine takes only a newer one, whose
 * images it checks are signed as it checks its own.
 *
 * K3s follows the host service it is installed by, so it moves last, and only while the Site is stopped or none of
 * its runs is on the machine: a run is spoken to through K3s, and would be cut off.
 */
import { siteImagesWanted, siteRefs } from '../images/siteImages'
import { checkImages, fetchImages } from '../images/images'
import { isPublishedVersion } from '../images/published'
import { holding } from '../backups/take'
import { installed, type Context } from '../service/context'
import { installationOf, type ClusterMachine } from '../state/installation'
import { readLock } from '../lifecycle/lock'
import { moveHostServiceFirst } from '../upgrades/hostService'
import { compare } from '../upgrades/versions'
import { OWN_CREDENTIAL } from './diskMark'
import { installK3sAgent } from './installCluster'
import { Kubectl } from './kubectl'
import type { Machine } from './machine'
import { reportBehind } from './machineWatch'
import { K3S } from './pins'
import { stepUnderWay } from './joining'
import { k3sVersion, raiseK3s, settleIfStopped } from './raiseK3s'

/** On each further machine, by the first: what it is to run. */
export const WANTED = 'agenthix.io/version-wanted'
/** On each further machine, by itself: what it runs. */
export const RUNS = 'agenthix.io/version'

/** `stopped`: the Site is stopped for its upgrade, so nothing is cut off. */
export type Wanted = { host: string; site: string; stopped?: true }

type Node = { metadata: { name: string; annotations?: Record<string, string> }; status?: { conditions?: { type: string; status: string }[] } }

export function parseWanted(text: string | undefined): Wanted | null {
  try {
    const v = JSON.parse(text ?? 'null') as Partial<Record<keyof Wanted, unknown>> | null
    if (typeof v?.host !== 'string' || typeof v.site !== 'string' || !isPublishedVersion(v.host) || !isPublishedVersion(v.site)) return null
    return { host: v.host, site: v.site, ...(v.stopped === true ? { stopped: true as const } : {}) }
  } catch {
    return null
  }
}

const runs = (w: Wanted) => JSON.stringify({ host: w.host, site: w.site })
const isReady = (n: Node) => !!n.status?.conditions?.some(c => c.type === 'Ready' && c.status === 'True')
const others = (nodes: readonly Node[], here: ClusterMachine) => nodes.filter(n => here.others?.some(o => o.machine === n.metadata.name))

async function say(kubectl: Kubectl, nodes: readonly Node[], wanted: Wanted): Promise<void> {
  const text = JSON.stringify(wanted)
  for (const n of nodes) if (n.metadata.annotations?.[WANTED] !== text) await kubectl.call(['annotate', 'node', n.metadata.name, '--overwrite', `${WANTED}=${text}`])
}

/** On the first machine, all the time: one that was off, or has just joined, is told as well. */
export async function sayVersion(ctx: Context): Promise<void> {
  // An upgrade says it itself (`othersFollow`), and what is installed is still the old one then.
  if (readLock(ctx)) return
  const here = installationOf(ctx.state).cluster
  const site = installed(ctx).site?.settings.version
  const host = ctx.machine.hostServiceVersion
  if (!ctx.machineItself || !here?.others?.length || here.joined || !site || !isPublishedVersion(site) || !isPublishedVersion(host)) return
  const kubectl = new Kubectl(ctx.machineItself)
  await say(kubectl, others(await kubectl.list<Node>(['nodes']), here), { host, site })
}

/** Long enough to fetch a release's images on a slow line. The Site starts without a machine that takes longer. */
const FOLLOW_MS = 15 * 60_000

/**
 * With the Site stopped for its upgrade: the others follow, and those that have not within the time are named. One that
 * is off now is not waited for, and follows when it is back.
 */
export async function othersFollow(ctx: Context, site: string, withinMs = FOLLOW_MS): Promise<string[]> {
  const here = installationOf(ctx.state).cluster
  const host = ctx.machine.hostServiceVersion
  if (!ctx.machineItself || !here?.others?.length || !isPublishedVersion(site) || !isPublishedVersion(host)) return []
  const kubectl = new Kubectl(ctx.machineItself)
  const wanted: Wanted = { host, site, stopped: true }
  const all = others(await kubectl.list<Node>(['nodes']), here)
  await say(kubectl, all, wanted)
  let late = all.filter(isReady).map(n => n.metadata.name)
  for (const until = ctx.now().getTime() + withinMs; late.length;) {
    const now = await kubectl.list<Node>(['nodes']).catch(() => [])
    late = late.filter(name => now.find(n => n.metadata.name === name)?.metadata.annotations?.[RUNS] !== runs(wanted))
    if (!late.length || ctx.now().getTime() >= until) break
    await ctx.sleep(ctx.waits.pollMs)
  }
  return late
}

const RUNS_HERE = `k3s crictl pods --state Ready -o json | grep -c '"namespace": "agenthix-runs-' || true`

/** On a further machine: one look at what it is to run, and the way there. */
export async function followVersion(ctx: Context): Promise<void> {
  const here = installationOf(ctx.state).cluster
  const machine = ctx.machineItself
  const own = ctx.machine.hostServiceVersion
  if (!machine || !here?.joined) return
  // The cluster is asked through this machine's own K3s, so one that an upgrade left stopped is started first. Joining,
  // leaving and an uninstall start and stop it themselves.
  if (!stepUnderWay() && holding() !== 'uninstall') await settleIfStopped(machine, 'k3s-agent')
  const asked = ['k3s', 'kubectl', '--kubeconfig', OWN_CREDENTIAL]
  if (!isPublishedVersion(own)) {
    // A development build is switched by hand on each machine. Its K3s follows the first machine's, never before it.
    const first = JSON.parse(await machine.ok([...asked, 'version', '-o', 'json'])) as { serverVersion?: { gitVersion?: string } }
    if (first.serverVersion?.gitVersion === K3S.version && await k3sVersion(machine) !== K3S.version && !Number(await machine.script(RUNS_HERE))) await moveK3s(ctx, machine, here)
    return
  }
  const node = JSON.parse(await machine.ok([...asked, 'get', 'node', here.machine, '-o', 'json'])) as Node
  const wanted = parseWanted(node.metadata.annotations?.[WANTED])
  if (!wanted || node.metadata.annotations?.[RUNS] === runs(wanted)) return
  // Replaced by the new one, which looks again as it starts. A first machine on an older one is not followed.
  if (compare(wanted.host, own) > 0) await moveHostServiceFirst(ctx, wanted.host)
  if (compare(wanted.host, own) < 0) return
  const { pins } = await checkImages(ctx, siteImagesWanted(wanted.site))
  const refs = siteRefs(pins, wanted.site)
  await fetchImages(ctx, refs)
  for (const ref of refs) await machine.giveImage(ref, await machine.imageHere(ref))
  if (!wanted.stopped && Number(await machine.script(RUNS_HERE)) > 0) return
  await moveK3s(ctx, machine, here)
  await machine.ok([...asked, 'annotate', 'node', here.machine, '--overwrite', `${RUNS}=${runs(wanted)}`])
}

async function moveK3s(ctx: Context, machine: Machine, here: ClusterMachine): Promise<void> {
  const paths = await ctx.machinePaths()
  if (!paths) throw new Error('the host service cannot find its state folder on this machine')
  const into = { machine, state: ctx.state, stateOnMachine: paths.state, namespace: ctx.names.namespace }
  // It joined already: its own credential lets it in from here on, and the token's minutes are over.
  await raiseK3s(machine, 'k3s-agent', () => installK3sAgent(into, here, here.joined!.server, ''))
}

/** From the host service's start, on every machine of a Site in a cluster. */
export function watchVersion(ctx: Context, everyMs: number, log: (line: string) => void): () => void {
  let looking = false
  let said = ''
  const look = () => {
    if (looking) return
    looking = true
    const further = !!installationOf(ctx.state).cluster?.joined
    const work = further ? followVersion(ctx) : sayVersion(ctx)
    work.then(() => { said = ''; reportBehind(ctx, null) }, (err: unknown) => {
      const why = `${further ? "This machine does not run its Site's version yet" : "The Site's other machines could not be told its version"}: ${err instanceof Error ? err.message : String(err)}`
      if (why !== said) log(why)
      reportBehind(ctx, why)
      said = why
    }).finally(() => { looking = false })
  }
  look()
  const timer = setInterval(look, everyMs)
  return () => clearInterval(timer)
}
