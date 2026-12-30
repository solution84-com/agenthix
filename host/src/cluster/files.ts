/**
 * The files a Site's machines read from each other (ADR-0242). Each has a files server while the Site has several, and
 * finds every other machine's folder at the path it has on that one, holding what is served to it. So a run finds a
 * folder at the same path on every machine.
 */
import { clusterFilesAddress, homeFolder, homesFolder, isClusterNode, machineNumber, OLDER_COPIES, podAddressOf, SERVED_MACHINES, SERVED_WHOLE } from '@agenthix/core'
import { siteDataPath } from '../compose/projects'
import { Refusal } from '../owner/results'
import type { Context } from '../service/context'
import { installationOf, type ClusterMachine } from '../state/installation'
import { FILES_LABEL, FILES_NAMESPACE, filesManifests, filesName } from './filesPod'
import { Kubectl } from './kubectl'
import type { Machine } from './machine'
import { ownImage } from './ownImage'

type Node = { metadata: { name: string }; spec: { podCIDR?: string } }

const JOINED_WAIT_MS = 60_000
const JOINED_AGAIN_MS = 3000

/** The Site's folder on its first machine. */
export async function siteFolder(ctx: Context): Promise<string> {
  const paths = await ctx.machinePaths()
  if (!paths) throw new Refusal('failed', 'The host service cannot find its state folder on this machine.')
  return siteDataPath(paths)
}

/** What a machine needs of its own to serve its folder. */
async function readyToServe(machine: Machine, image: string): Promise<void> {
  await machine.script('modprobe nfsd')
  await machine.giveImage(image, await machine.imageHere(image))
}

/** Its folder belongs to the user every container of the Site runs as. */
export async function readyFurther(ctx: Context, machine: Machine, folder: string): Promise<void> {
  await machine.script('[ -d "$1" ] || { install -d -m 0755 "$(dirname "$1")"; install -d -m 0700 -o 1001 -g 1001 "$1" "$1/run"; }', [folder])
  await readyToServe(machine, await ownImage(ctx))
}

/** Made, or brought to the machines the Site has now; removed once it has one. `image`: the host service's own. */
async function keepServers(kubectl: Kubectl, here: ClusterMachine, root: string, image: string, joined?: string): Promise<void> {
  const ours = new Set([here.machine, ...(here.others ?? []).map(o => o.machine)])
  const address = new Map((await kubectl.list<Node>(['nodes'])).flatMap(n => {
    const at = ours.has(n.metadata.name) ? podAddressOf(n.spec.podCIDR ?? '') : null
    return at ? [[n.metadata.name, at] as const] : []
  }))
  const machines = [...address.keys()].sort()
  if (machines.length < 2) return void await kubectl.call(['delete', 'namespace', FILES_NAMESPACE, '--ignore-not-found', '--timeout=120s'], { timeoutMs: 150_000 })
  await readyToServe(kubectl.machine, image)
  await kubectl.apply(machines.flatMap(machine => filesManifests({
    image, machine, root: homeFolder(root, here.machine, machine), machines,
    clients: machines.filter(m => m !== machine).map(m => address.get(m)!), whole: machine === here.machine ? undefined : address.get(here.machine),
  })))
  await kubectl.call(['-n', FILES_NAMESPACE, 'delete', 'deployment,service,networkpolicy', '-l', `${FILES_LABEL} notin (${machines.join(',')})`, '--timeout=60s'], { timeoutMs: 90_000 })
  // Not of every one: a machine that is off holds up nothing on the others.
  for (const machine of new Set([here.machine, ...(joined ? [joined] : [])])) {
    await kubectl.call(['-n', FILES_NAMESPACE, 'rollout', 'status', `deployment/${filesName(machine)}`, '--timeout=300s'], { timeoutMs: 330_000 })
  }
}

/** On the first machine, whenever the Site's machines changed. `joined`: the one that is new. */
export async function keepFiles(ctx: Context, joined?: string): Promise<void> {
  const here = installationOf(ctx.state).cluster
  if (!here || here.joined || !ctx.machineItself) return
  const root = await siteFolder(ctx)
  await keepServers(new Kubectl(ctx.machineItself), here, root, await ownImage(ctx), joined)
  await forgetOthers(ctx.machineItself, root, (here.others ?? []).map(o => o.machine))
  if (joined) await mountJoined(ctx.machineItself, root, here.machine, joined)
}

/** Its server runs a few seconds before the cluster's network lets this machine through to it. */
async function mountJoined(machine: Machine, root: string, first: string, joined: string): Promise<void> {
  for (const end = Date.now() + JOINED_WAIT_MS; ;) {
    try {
      return void await mountHome(machine, root, first, joined, true)
    } catch (err) {
      if (Date.now() >= end) throw err
    }
    await new Promise(r => setTimeout(r, JOINED_AGAIN_MS))
  }
}

/**
 * The kernel mounts it alone, so the machine needs no package. `softerr`: when the other machine is gone, a call
 * fails in seconds instead of waiting for ever. `lookupcache=positive`: a folder served since is found at once. The
 * folder it is mounted on is root's, so nothing of the Site's is ever written there while it is not.
 * Both the watch below and a machine's joining may mount it at one moment; the later one finds it done.
 */
const MOUNT = `
mountpoint -q "$1" && exit 0
[ -z "$(ls -A "$1" 2>/dev/null)" ] || { echo "$1 is not empty, and another machine's files are mounted there" >&2; exit 1; }
modprobe nfs
[ -d "$1" ] || install -d -m 0755 "$1"
timeout 20 mount -i -t nfs4 -o "vers=4.2,addr=$2,clientaddr=0.0.0.0,softerr,timeo=50,retrans=1,lookupcache=positive,noatime,nosuid,nodev" "$2:/$3" "$1" || mountpoint -q "$1"`

/** The folder of `home`, mounted at the path it has there. `whole`: all of it, which only the Site's first machine is served. */
export const mountHome = (machine: Machine, root: string, first: string, home: string, whole = false): Promise<string> =>
  machine.script(MOUNT, [homeFolder(root, first, home), clusterFilesAddress(machineNumber(home)), whole ? SERVED_WHOLE : ''])

// Whether it is mounted is read, not asked of the folder, and nor is where it leads (`-c`): both wait on a machine that
// is gone. The folder is removed only when it is empty: under a mount that stayed are another machine's files.
const UNMOUNT = `mounted() { findmnt -rn "$1" >/dev/null; }
unmount() { ! mounted "$1" || umount -c -f -l "$1"; rmdir "$1" 2>/dev/null || true; }`

export const unmountHome = (machine: Machine, folder: string): Promise<string> => machine.script(`${UNMOUNT}; unmount "$1"`, [folder])

/** Unmounts every other machine's folder but those of `machines`. */
const forgetOthers = (machine: Machine, root: string, machines: readonly string[]): Promise<string> =>
  machine.script(`${UNMOUNT}
homes=$1; shift
for at in "$homes"/*; do
  mounted "$at" || continue
  for m in "$@"; do [ "$at" != "$homes/$m" ] || continue 2; done
  unmount "$at"
done`, [homesFolder(root), ...machines])

/** On a machine that leaves the Site, before K3s goes: that waits a minute and more on a folder nothing serves any longer. */
export async function leaveOthers(machine: Machine, root: string): Promise<void> {
  await unmountHome(machine, root)
  await forgetOthers(machine, root, [])
}

/** And once it is gone: nothing of the others' stays, nor its own folder, unless a project's files are in it, older copies among them. Gives whether they are. */
export async function leaveFiles(machine: Machine, root: string, own: string): Promise<boolean> {
  // The watch below may have mounted one again.
  await leaveOthers(machine, root)
  const kept = await machine.script(`for of in projects users ${OLDER_COPIES}; do [ -z "$(ls -A "$1/$of" 2>/dev/null)" ] || { echo kept; exit 0; }; done; rm -rf -- "$1"; rmdir "$(dirname "$1")" 2>/dev/null || true`, [homeFolder(root, '', own)])
  return kept.trim() === 'kept'
}

const AGAIN_MS = 10_000
const LOOK_MS = 60_000

/**
 * Kept from the host service's start: the servers once, which another version of the host service replaces, and on
 * every machine the others' folders, which a restart of the machine takes away.
 */
export function watchFiles(ctx: Context, log: (line: string) => void): () => void {
  let timer: NodeJS.Timeout
  const said = new Map<string, string>()
  let ready = false
  /** One machine that is off keeps none of the others' folders away. */
  const attempt = async (what: string, words: string, work: () => Promise<unknown>): Promise<boolean> => {
    try {
      await work()
      said.delete(what)
      return true
    } catch (err) {
      const why = `${words}: ${err instanceof Error ? err.message : String(err)}`
      if (why !== said.get(what)) log(why)
      said.set(what, why)
      return false
    }
  }
  const look = async () => {
    const here = installationOf(ctx.state).cluster
    const machine = ctx.machineItself
    if (!here || !machine || (!here.joined && !here.others?.length)) return LOOK_MS
    let well = true
    const mount = async (root: string, first: string, home: string) => {
      well = await attempt(home, `The files of the projects on ${home} could not be reached, so no run of theirs starts here`, () => mountHome(machine, root, first, home, !here.joined)) && well
    }
    if (!here.joined) {
      const root = await siteFolder(ctx)
      for (const { machine: home } of here.others!) await mount(root, here.machine, home)
      return well ? LOOK_MS : AGAIN_MS
    }
    const { root } = here.joined
    // While it joins with files it kept, they go into the folder first, which must not be there yet (kept.ts).
    if (!ready && !installationOf(ctx.state).kept) ready = well = await attempt('own', 'This machine could not be made ready to serve its files', () => readyFurther(ctx, machine, homeFolder(root, '', here.machine)))
    const first = await attempt('first', "The Site's files could not be reached on its first machine, so no run starts here", () => mountFirst(machine, root))
    if (!first) return AGAIN_MS
    let names: string[] = []
    well = await attempt('names', "The Site's machines could not be read from its first one", async () => { names = await machinesServed(machine, root) }) && well
    const [one = '', ...others] = names.sort((a, b) => machineNumber(a) - machineNumber(b))
    if (one) await attempt('left', 'The files of a machine that left the Site could not be unmounted', () => forgetOthers(machine, root, others.filter(m => m !== here.machine)))
    for (const home of others) if (home !== here.machine) await mount(root, one, home)
    return well ? LOOK_MS : AGAIN_MS
  }
  const next = () => void look().catch(() => AGAIN_MS).then(ms => { timer = setTimeout(next, ms) })
  if (installationOf(ctx.state).cluster?.others?.length) {
    keepFiles(ctx).catch((err: unknown) => log(`The servers of the Site's files could not be brought up to date: ${err instanceof Error ? err.message : String(err)}`))
  }
  timer = setTimeout(next, 0)
  return () => clearTimeout(timer)
}

/** The first machine is always number 1 (joining.ts), so its address is known before any name is. */
export const mountFirst = (machine: Machine, root: string): Promise<string> => machine.script(MOUNT, [root, clusterFilesAddress(1), ''])

/** What the first machine says the Site's machines are: this one's Kubernetes may read no machine but its own. */
async function machinesServed(machine: Machine, root: string): Promise<string[]> {
  const names = (await machine.ok(['cat', `${root}/${SERVED_MACHINES}`])).split('\n').filter(Boolean)
  if (!names.every(isClusterNode)) throw new Error('they are not names of machines')
  return names
}
