/**
 * The one door to a Site's cluster: a machine that still holds something of an earlier one starts no other and joins
 * none, whatever the reason that it does. Joining over it would end the Computers there with what they have not saved,
 * and the files of its projects would no longer be found. The record says it, and so does the machine itself, since a
 * host service that was installed anew has no record of what runs there.
 */
import { homeFolder, OLDER_COPIES } from '@agenthix/core'
import { cmd } from '../cli/words'
import { isDockersOwnMachine } from '../protections/machine'
import { Refusal } from '../owner/results'
import type { Context } from '../service/context'
import { installationOf } from '../state/installation'
import { computersHere } from './computersHere'
import { machineFacts } from './installCluster'
import { olderIn, projectsIn } from './kept'
import type { Machine } from './machine'

/** `further`: of a Site that this machine joined, or nobody knows of what. A number is null when it can't be told. */
export type Held = { as: 'first' | 'further'; computers: number | null }

export async function heldHere(ctx: Context, machine: Machine): Promise<Held | null> {
  const { cluster } = installationOf(ctx.state)
  const { k3s, agent } = await machineFacts(machine, ctx.names.namespace)
  const computers = await computersHere(machine).then(c => c.length, () => null)
  if (cluster?.joined || (!cluster && k3s === 'ours' && agent)) return { as: 'further', computers }
  if (cluster || k3s === 'ours') return { as: 'first', computers }
  return computers === 0 ? null : { as: 'further', computers }
}

function refused(ctx: Context, { computers }: Held): Refusal {
  const { name } = ctx.machine
  const runs = computers === null ? ' Whether a Computer runs there can\'t be told.'
    : computers ? ` ${computers === 1 ? 'A Computer still runs' : `${computers} Computers still run`} there, whose work may not be saved.` : ''
  return new Refusal('conflict', `${name} still has what an earlier Site put on it.${runs} Clear it first: run ${cmd('uninstall')} there, which names the Computers and the project files that go with it before it asks. Then install Agenthix on it again and connect it. Nothing was changed.`)
}

/** Before it joins a Site: it must hold nothing. */
export async function mayJoin(ctx: Context, machine: Machine): Promise<void> {
  const held = await heldHere(ctx, machine)
  if (held) throw refused(ctx, held)
}

/** Before it starts a Site or gets one back: what it holds as a Site's first machine, it goes on with. */
export async function mayStartSite(ctx: Context, machine: Machine): Promise<void> {
  const held = await heldHere(ctx, machine)
  if (held?.as === 'further') throw refused(ctx, held)
}

/** The same, before a site is on its way here: on a machine that can't run a cluster there is nothing to ask. */
export async function mayTakeSite(ctx: Context): Promise<void> {
  if (ctx.machineItself && !isDockersOwnMachine(await ctx.docker.system())) await mayStartSite(ctx, ctx.machineItself)
}

/** The projects' files that only this machine may have: of the Site it is in, and those it kept of one that it left. */
export async function filesHeld(ctx: Context, machine: Machine): Promise<{ folder: string; projects: number | null }[]> {
  const { cluster, kept } = installationOf(ctx.state)
  const folders = new Set([...(cluster?.joined ? [homeFolder(cluster.joined.root, '', cluster.machine)] : []), ...(kept ? [kept.folder] : [])])
  const all = (await Promise.all([...folders].map(async folder => [
    { folder, projects: await projectsIn(machine, folder).then(p => p.length, () => null) },
    { folder: `${folder}/${OLDER_COPIES}`, projects: await olderIn(machine, folder).then(p => p.length, () => null) },
  ]))).flat()
  return all.filter(f => f.projects !== 0)
}
