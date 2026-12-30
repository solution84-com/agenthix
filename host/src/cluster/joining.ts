/**
 * A Site's machines, as they come and go (ADR-0240; core's host/cluster.ts has each step's request). The Fleet Console
 * asks one step at a time, of the machine it is for. A new machine is let in by the Site's first one alone, with a
 * token sealed to the new one's identity, that lets in only a machine that runs work, and only for minutes: never the
 * cluster's own lasting one, with which a machine could take the cluster over.
 */
import net from 'node:net'
import {
  CLUSTER_MAX_MACHINES, CLUSTER_PORTS, homeFolder, OLDER_COPIES, parseClusterInvite,
  type ClusterMachineFacts, type ClusterRequest, type ClusterResults, type HostIdentity,
} from '@agenthix/core'
import { EnvelopeReplayGuard, fingerprintOf, openEnvelope, sealEnvelope } from '@agenthix/core/host-crypto'
import { backedUpFirst } from '../backups/beforeOneMachine'
import { wentWith } from '../backups/hourly/take'
import { failedTwice } from '../backups/hourly/known'
import { readHourly, severalHere } from '../backups/hourly/record'
import { refuseWhileLocked } from '../lifecycle/lock'
import { restorePartway } from '../backups/partway'
import { exclusiveWhenFree, holding } from '../backups/take'
import { lostProjects, giveUpLost, restoreLost, restoringNow } from '../backups/hourly/lost'
import { siteImagesWanted, siteRefs } from '../images/siteImages'
import { checkImages, fetchImages } from '../images/images'
import { kernelStep } from '../install/landlock'
import { hostKeys } from '../identity/identity'
import { Refusal } from '../owner/results'
import { Firewall, nftCli } from '../protections/firewall'
import { isDockersOwnMachine } from '../protections/machine'
import { askHomesPlan, siteContainerOf } from '../status/siteControl'
import { clusterRecorded, removeTable } from '../protections/protections'
import { installed, type Context } from '../service/context'
import { clusterAddresses, forgetCluster, installationOf, recordCluster, recordKept, type ClusterMachine } from '../state/installation'
import { mayClear } from './computersHere'
import { keepFiles, leaveFiles, leaveOthers, readyFurther, siteFolder } from './files'
import { clusterTableFor } from './firewall'
import { mayJoin } from './held'
import { installK3sAgent, machineFacts, machineRefusal, removeK3s } from './installCluster'
import { processorRefusal } from './joinCheck'
import { JOINING_TAINT } from './k3s'
import { keptHere, nameFor, takeBack, keptOnLeaving } from './kept'
import { Kubectl } from './kubectl'
import { computersOn, forgetComputers, homesOf, projectsOn, readyToLeave, stays } from './leaving'
import type { Machine } from './machine'

/** Long enough for the new machine to fetch the Site's images on a slow line before it uses the token. */
const INVITE_MINUTES = 30
const READY_MS = 5 * 60_000

type Ask<O extends ClusterRequest['op']> = Extract<ClusterRequest, { op: O }>

const conflict = (text: string) => new Refusal('conflict', `${text} Nothing was changed.`)

const MAC = 'A Mac runs as a Site of its own, and shares it with no other machine. Run Agenthix on Linux to have a Site of several machines, or add this machine as a Site of its own.'

async function itself(ctx: Context): Promise<Machine> {
  if (isDockersOwnMachine(await ctx.docker.system())) throw conflict(MAC)
  if (!ctx.machineItself) throw new Refusal('failed', 'The host service cannot reach the machine it runs on.')
  return ctx.machineItself
}

/** The Site's first machine, which alone lets others in and takes them out. */
async function first(ctx: Context): Promise<{ machine: Machine; here: ClusterMachine }> {
  const machine = await itself(ctx)
  const here = installationOf(ctx.state).cluster
  if (here?.joined) throw conflict(`${ctx.machine.name} is not the Site's first machine.`)
  if (!here || !installed(ctx).site) throw conflict(`The Site on ${ctx.machine.name} runs in Docker, which one machine does alone.`)
  return { machine, here }
}

/** What changes the Site's machines waits for whatever stops, moves or ends the Site itself. */
function refuseMeanwhile(ctx: Context): void {
  refuseWhileLocked(ctx)
  if (restorePartway(ctx)) throw new Refusal('busy', 'The Site is being restored. Try again when that is done.')
  const now = holding()
  if (now === 'move' || now === 'erase' || now === 'uninstall') throw new Refusal('busy', `A ${now} is running on this machine. Try again when it is done.`)
}

/**
 * This starts the Site's processes, so it never runs beside a change that stops them, also one that began since the step
 * did. A backup, or a lost machine's projects being restored, stops none, and may take long.
 */
async function keepHomes(ctx: Context): Promise<void> {
  const work = () => ctx.docker.keepHomes()
  const beside = holding() === 'backup' || (holding() === 'restore' && restoringNow(ctx))
  if (!beside) return exclusiveWhenFree(ctx, "change of the site's machines", work)
  refuseWhileLocked(ctx)
  return work()
}

async function rulesHold(): Promise<void> {
  const why = await clusterRecorded()
  if (why) throw new Refusal('failed', why)
}

export async function check(ctx: Context): Promise<ClusterMachineFacts> {
  const machine = await itself(ctx)
  const { site, hq } = installed(ctx)
  if (hq || site) throw conflict(`${ctx.machine.name} already runs ${hq ? 'HQ' : 'a site'}, so it can't be another Site's machine.`)
  const facts = await machineFacts(machine, ctx.names.namespace)
  const why = machineRefusal(facts)
  if (why) throw conflict(why)
  await mayJoin(ctx, machine)
  const keeps = await keptHere(ctx, machine)
  return { processor: facts.processor, address: facts.address, version: ctx.machine.hostServiceVersion, ...(keeps ? { keeps } : {}) }
}

export async function admit(ctx: Context, { peerIdentity, membershipId, machine: joining }: Ask<'cluster.admit'>): Promise<ClusterResults['cluster.admit']> {
  const { machine, here } = await first(ctx)
  const root = await siteFolder(ctx)
  if (joining.version !== ctx.machine.hostServiceVersion) {
    throw conflict(`A Site's machines all run one version. ${ctx.machine.name} runs ${ctx.machine.hostServiceVersion}, and the new machine ${joining.version}.`)
  }
  const why = processorRefusal(joining.processor, (await machineFacts(machine, ctx.names.namespace)).processor)
  if (why) throw conflict(why)
  const fingerprint = await fingerprintOf(peerIdentity)
  const others = (here.others ?? []).filter(o => o.fingerprint !== fingerprint)
  if (joining.address === here.address || others.some(o => o.address === joining.address)) {
    throw conflict(`Another of the Site's machines already has the address ${joining.address}.`)
  }
  if (others.length + 2 > CLUSTER_MAX_MACHINES) throw conflict(`A Site has at most ${CLUSTER_MAX_MACHINES} machines.`)
  const node = here.others?.find(o => o.fingerprint === fingerprint)?.machine
    ?? nameFor(ctx.names.namespace, new Set([here.machine, ...(here.others ?? []).map(o => o.machine)]), await homesOf(new Kubectl(machine), root), joining.keeps)
  if (otherOf(here, membershipId)) throw conflict('That machine was let in already.')
  const now = { ...here, others: [...others, { machine: node, address: joining.address, fingerprint, membershipId }] }
  // Nothing awaits between this and the record, which is where a move or an erase looks for other machines.
  refuseMeanwhile(ctx)
  recordCluster(ctx.state, now)
  await rulesHold()
  const token = (await machine.ok(['k3s', 'token', 'create', '--ttl', `${INVITE_MINUTES}m`])).trim().split('\n').pop()!
  return {
    node, machines: clusterAddresses(now),
    invite: await sealEnvelope({
      sender: await hostKeys(ctx.state), recipient: peerIdentity, now: ctx.now().getTime(),
      message: { kind: 'clusterInvite', invite: { node, membershipId, server: here.address, token, root } },
    }),
  }
}

export async function members(ctx: Context, { machines }: Ask<'cluster.members'>): Promise<ClusterResults['cluster.members']> {
  const here = installationOf(ctx.state).cluster
  if (!here?.joined) throw conflict(`${ctx.machine.name} joined no Site as a further machine.`)
  if (!machines.includes(here.address) || !machines.includes(here.joined.server)) throw conflict('The addresses leave out this machine or the Site\'s first one.')
  recordCluster(ctx.state, { ...here, joined: { ...here.joined, machines } })
  await rulesHold()
  return { machines }
}

/** A request answers nothing this machine asked, so each invitation is taken once by its id, as every request is. */
const invitations = new EnvelopeReplayGuard()

async function opened(ctx: Context, from: HostIdentity, envelope: Ask<'cluster.join'>['invite']) {
  const sender = await fingerprintOf(from)
  const r = await openEnvelope(envelope, {
    recipient: await hostKeys(ctx.state), pinned: fp => (fp === sender ? from : null), replay: invitations, now: ctx.now().getTime(),
  })
  const message = r.ok ? r.message as { kind?: unknown; invite?: unknown } : null
  const invite = message?.kind === 'clusterInvite' ? parseClusterInvite(message.invite) : null
  if (!invite) throw conflict("What this machine was sent to join with is not the Site's first machine's, or came too late. Try again.")
  return invite
}

/** Whether the first machine's Kubernetes API answers from here, before anything is installed. */
const answers = (address: string): Promise<boolean> => new Promise(resolve => {
  const socket = net.connect({ host: address, port: CLUSTER_PORTS.kubernetesApi, timeout: 10_000 })
  const end = (reached: boolean) => { socket.destroy(); resolve(reached) }
  socket.once('connect', () => end(true)).once('timeout', () => end(false)).once('error', () => end(false))
})

export async function join(ctx: Context, { peerIdentity, invite: envelope, machines }: Ask<'cluster.join'>, reaches = answers): Promise<ClusterResults['cluster.join']> {
  const { address, version } = await check(ctx)
  const machine = await itself(ctx)
  const paths = await ctx.machinePaths()
  if (!paths) throw new Refusal('failed', 'The host service cannot find its state folder on this machine.')
  const { node, membershipId, server, token, root } = await opened(ctx, peerIdentity, envelope)
  if (!machines.includes(address) || !machines.includes(server)) throw conflict('The addresses leave out this machine or the Site\'s first one.')
  if (!(await reaches(server))) {
    throw conflict(`This machine can't reach the Site's first machine at ${server}. A Site's machines must be on one network, where each reaches the others.`)
  }
  const { pins } = await checkImages(ctx, siteImagesWanted(version))
  const refs = siteRefs(pins, version)
  await fetchImages(ctx, refs)
  await kernelStep(ctx, () => {}, pins.agent!, 'install')
  const here: ClusterMachine = { machine: node, address, joined: { server, machines, root, membershipId } }
  recordCluster(ctx.state, here)
  await rulesHold()
  await installK3sAgent({ machine, state: ctx.state, stateOnMachine: paths.state, namespace: ctx.names.namespace }, here, server, token)
  for (const ref of refs) await machine.giveImage(ref, await machine.imageHere(ref))
  await takeBack(ctx, machine, root, node)
  await readyFurther(ctx, machine, homeFolder(root, '', node))
  return { node }
}

const otherOf = (here: ClusterMachine, membershipId: string | undefined) => here.others?.find(o => o.membershipId === membershipId)

function theOther(here: ClusterMachine, membershipId: string | undefined) {
  const other = otherOf(here, membershipId)
  if (!other) throw new Refusal('not_found', "That machine is no longer one of the Site's.")
  return other
}

/**
 * The highest number a press about each membership came with. Not on disk: a request sent before this host service
 * started is refused as such, so none older than its start can come.
 */
const presses = new Map<string, number>()
const lastPress = ({ membershipId, pressed }: { membershipId: string; pressed: number }) => {
  if (pressed < (presses.get(membershipId) ?? 0)) throw conflict('Something else was asked of this machine since.')
}

export async function welcome(ctx: Context, { membershipId }: Ask<'cluster.welcome'>): Promise<ClusterResults['cluster.welcome']> {
  const { machine, here } = await first(ctx)
  const { machine: node, address } = theOther(here, membershipId)
  const kubectl = new Kubectl(machine)
  await kubectl.call(['wait', '--for=condition=Ready', `node/${node}`, `--timeout=${READY_MS / 1000}s`], { timeoutMs: READY_MS + 30_000 }).catch(() => {
    throw new Refusal('failed', `The new machine did not become ready in the Site's cluster. Check that it and ${ctx.machine.name} reach each other on UDP port ${CLUSTER_PORTS.wireGuard}.`)
  })
  // The name was given to one machine; a node of that name at another address is not it.
  const at = await kubectl.call(['get', `node/${node}`, '-o', 'jsonpath={.status.addresses[?(@.type=="InternalIP")].address}'])
  if (at.trim() !== address) throw new Refusal('failed', `The machine that joined as ${node} is at ${at.trim()}, not at ${address}, so nothing is placed on it.`)
  await keepFiles(ctx, node)
  await keepHomes(ctx)
  // The cluster may still have it from before, as one that was to leave.
  await stays(kubectl, node)
  await kubectl.call(['taint', 'nodes', node, `${JOINING_TAINT}-`]).catch((err: unknown) => {
    if (!/not found/.test(String(err))) throw err
  })
  return { node }
}

export async function remove(ctx: Context, { membershipId, pressed, loseComputers }: Ask<'cluster.remove'>): Promise<ClusterResults['cluster.remove']> {
  const { machine, here } = await first(ctx)
  if (restoringNow(ctx)) throw new Refusal('busy', "A lost machine's projects are being restored onto the others. Try again when that is done.")
  refuseWhileLocked(ctx)
  if (restorePartway(ctx) || holding() === 'restore') throw new Refusal('busy', 'The Site is being restored. Try again when that is done.')
  const kubectl = new Kubectl(machine)
  // One that is out already, asked about again since the answer was lost or a step after it failed: those are done again.
  const node = otherOf(here, membershipId)?.machine
  if (!node) return afterRemoval(ctx, here)
  lastPress({ membershipId, pressed })
  const now = await readyToLeave(kubectl, node, await siteFolder(ctx), ctx.now(), loseComputers)
  if ('leaving' in now || 'stays' in now) return now
  // Nothing keeps a machine that is gone in the Site, not even a backup that fails.
  const backedUp = await backedUpFirst(ctx, `${membershipId} ${pressed}`, node).catch(async (err: unknown) => {
    if (!now.answers) return true
    await stays(kubectl, node)
    throw err
  })
  if (!backedUp) return { leaving: { projects: 0, runs: 0, computers: [], answers: now.answers, backingUp: true } }
  // *Keep it in the site* may have come meanwhile, and been told to ask again.
  lastPress({ membershipId, pressed })
  await kubectl.call(['delete', 'node', node, '--ignore-not-found', '--timeout=60s'], { timeoutMs: 90_000 })
  await forgetComputers(kubectl, now.endsWithIt)
  await kubectl.call(['-n', 'kube-system', 'delete', 'secret', `${node}.node-password.k3s`, '--ignore-not-found'])
  const after = { ...here, others: here.others!.filter(o => o.machine !== node), computersOff: without(here.computersOff, node), computersOn: without(here.computersOn, node) }
  // Before the record: asked again after a stop in between, a machine that is out of it is not looked for.
  wentWith(ctx, node)
  recordCluster(ctx.state, after)
  return afterRemoval(ctx, after)
}

/** The Site as it is without the machine, and the addresses that its others are to be told. */
async function afterRemoval(ctx: Context, here: ClusterMachine): Promise<{ machines: string[] }> {
  // From here on its address no longer reaches the cluster, whatever credential the machine kept.
  await rulesHold()
  await keepHomes(ctx)
  await keepFiles(ctx)
  return { machines: clusterAddresses(here) }
}

export async function holds(ctx: Context, { membershipId }: Ask<'cluster.holds'>): Promise<ClusterResults['cluster.holds']> {
  const { machine, here } = await first(ctx)
  const { machine: node } = theOther(here, membershipId)
  const kubectl = new Kubectl(machine)
  const root = await siteFolder(ctx)
  const homes = await homesOf(kubectl, root)
  const projects = projectsOn(homes, node)
  const container = siteContainerOf(ctx.state.path('site', 'compose.json'))
  const plan = projects.length && container ? await askHomesPlan(ctx.docker, container, node).catch(() => null) : null
  const older = (homes?.older?.[node] ?? []).map(c => ({
    ...c, folder: `${homeFolder(root, here.machine, node)}/${OLDER_COPIES}/${c.folder}`,
    on: Object.entries(homes!.machines).find(([, ids]) => ids.includes(c.project))?.[0] ?? here.machine,
  }))
  return { projects, computers: (await computersOn(kubectl, node)).map(c => c.id), ...(plan ? { plan } : {}), ...(older.length ? { older } : {}) }
}

export async function keep(ctx: Context, { membershipId, pressed }: Ask<'cluster.keep'>): Promise<ClusterResults['cluster.keep']> {
  const { machine, here } = await first(ctx)
  const node = otherOf(here, membershipId)?.machine
  if (!node) return afterRemoval(ctx, here)
  lastPress({ membershipId, pressed })
  await stays(new Kubectl(machine), node)
  return { stays: true }
}

export async function lost(ctx: Context, { membershipId }: Ask<'cluster.lost'>): Promise<ClusterResults['cluster.lost']> {
  const { here } = await first(ctx)
  return lostProjects(ctx, theOther(here, membershipId).machine)
}

export async function restore(ctx: Context, { membershipId, projects }: Ask<'cluster.restore'>): Promise<ClusterResults['cluster.restore']> {
  const { here } = await first(ctx)
  const { machine: node } = theOther(here, membershipId)
  await restoreLost(ctx, node, projects)
  return lostProjects(ctx, node)
}

export async function giveUp(ctx: Context, { membershipId, project }: Ask<'cluster.giveUp'>): Promise<ClusterResults['cluster.giveUp']> {
  const { here } = await first(ctx)
  const { machine: node } = theOther(here, membershipId)
  await giveUpLost(ctx, node, project)
  return lostProjects(ctx, node)
}

const without = (nodes: readonly string[] | undefined, node: string) => (nodes ?? []).filter(m => m !== node)

/** The machines are marked, and KubeVirt with them, by `watchComputers` within a minute. */
export async function computers(ctx: Context, { node, membershipId, on }: Ask<'cluster.computers'>): Promise<ClusterResults['cluster.computers']> {
  const { here } = await first(ctx)
  if ((membershipId ? theOther(here, membershipId) : here).machine !== node) throw new Refusal('not_found', `The Site has no machine ${node} with that membership.`)
  const [off, onHere] = [without(here.computersOff, node), without(here.computersOn, node)]
  recordCluster(ctx.state, { ...here, computersOff: on ? off : [...off, node], computersOn: on ? [...onHere, node] : onHere })
  return { node, on }
}

export async function machines(ctx: Context): Promise<ClusterResults['cluster.machines']> {
  const { here } = await first(ctx)
  return { others: (here.others ?? []).map(({ fingerprint, membershipId, machine: node }) => ({ fingerprint, membershipId, node })), machines: clusterAddresses(here) }
}

export async function leave(ctx: Context, request: Ask<'cluster.leave'>): Promise<ClusterResults['cluster.leave']> {
  const { cluster } = installationOf(ctx.state)
  if (cluster && !cluster.joined) throw conflict(`${ctx.machine.name} is the Site's first machine, which does not leave it.`)
  if (cluster) {
    const machine = await itself(ctx)
    await mayClear(machine, ctx.machine.name, cluster.joined!.membershipId, request)
    await leaveOthers(machine, cluster.joined!.root)
    await removeK3s(machine, ctx.names.namespace)
    const { machine: name, joined } = cluster
    // Before what says where they are is forgotten; taken back when nothing of a project's is there.
    const own = homeFolder(joined!.root, '', name)
    const kept = await keptOnLeaving(ctx, machine, { machine: name, folder: own })
    recordKept(ctx.state, kept)
    forgetCluster(ctx.state)
    if (!(await leaveFiles(machine, joined!.root, name)) && kept.folder === own) recordKept(ctx.state, null)
  }
  // Also when only this was left to do the last time. What keeps the rules does so while the cluster is recorded.
  await removeTable(new Firewall(nftCli), clusterTableFor(ctx.names.namespace))
  return { state: 'removed' }
}

/** How this machine's joining of a Site stands, for the `console connect` that waits for it (link/manage.ts). */
export type Joining = { state: 'underWay' | 'joined' } | { state: 'ended'; why: string }
let joining: Joining | null = null
export const joiningNow = (): Joining | null => joining
export const forgetJoining = (): void => { joining = null }

async function followed<T>(work: Promise<T>, then: Joining): Promise<T> {
  joining = { state: 'underWay' }
  try {
    const result = await work
    joining = then
    return result
  } catch (err) {
    joining = { state: 'ended', why: err instanceof Error ? err.message : String(err) }
    throw err
  }
}

let busy = false
/** Whether one of the steps below is under way on this machine. */
export const stepUnderWay = (): boolean => busy

/**
 * One step at a time: each reads the record of the Site's machines and writes it back. A question changes nothing, so it
 * is answered beside a step and holds none up: the Fleet Console asks one as it opens the dialog that starts a step.
 */
export async function clusterOperation(ctx: Context, request: ClusterRequest): Promise<ClusterResults[ClusterRequest['op']]> {
  if (request.op === 'cluster.holds') return holds(ctx, request)
  if (request.op === 'cluster.lost') return lost(ctx, request)
  if (request.op === 'cluster.machines') return machines(ctx)
  if (request.op === 'cluster.backups') return { failing: severalHere(ctx) ? failedTwice(readHourly(ctx), null) : [] }
  // Noted before a step under way is waited for, which looks again before it takes a machine out.
  if (request.op === 'cluster.remove' || request.op === 'cluster.keep') {
    const { membershipId, pressed } = request
    if (otherOf(installationOf(ctx.state).cluster ?? { machine: '', address: '' }, membershipId)) {
      lastPress(request)
      presses.set(membershipId, pressed)
    }
  }
  if (busy) throw new Refusal('busy', "This machine is already working on the Site's machines. Try again when it is done.")
  if (request.op !== 'cluster.check') refuseMeanwhile(ctx)
  busy = true
  try {
    switch (request.op) {
      case 'cluster.check': return await followed(check(ctx), { state: 'underWay' })
      case 'cluster.admit': return await admit(ctx, request)
      case 'cluster.members': return await members(ctx, request)
      case 'cluster.join': return await followed(join(ctx, request), { state: 'joined' })
      case 'cluster.welcome': return await welcome(ctx, request)
      case 'cluster.remove': return await remove(ctx, request)
      case 'cluster.keep': return await keep(ctx, request)
      case 'cluster.restore': return await restore(ctx, request)
      case 'cluster.giveUp': return await giveUp(ctx, request)
      case 'cluster.computers': return await computers(ctx, request)
      case 'cluster.leave': return await leave(ctx, request)
    }
  } finally {
    busy = false
  }
}

export const isClusterRequest = (r: { op: string }): r is ClusterRequest => r.op.startsWith('cluster.')
