/**
 * An erase and a move take away the site that runs its Computers, with what they have not saved: neither goes on while
 * one runs, unless a person chose to lose what is on it. HQ is where one is released, which saves its work first.
 */
import { COMPUTER_KIND, COMPUTER_OF, computerIdOf, type LoseComputers, type RunningComputer } from '@agenthix/core'
import { computersHere } from '../cluster/computersHere'
import { Kubectl } from '../cluster/kubectl'
import { KIND_LABEL } from '../cluster/siteRules'
import { cmd } from '../cli/words'
import { Refusal } from '../owner/results'
import { installed, type Context } from '../service/context'
import { installationOf } from '../state/installation'

type Named = { metadata: { name: string; namespace?: string; annotations?: Record<string, string>; deletionTimestamp?: string }; status?: { phase?: string } }
const OF_COMPUTERS = ['namespaces', '-l', `${KIND_LABEL}=${COMPUTER_KIND}`] as const

function projectOn(space: Named): string | null {
  try {
    const name = (JSON.parse(space.metadata.annotations?.[COMPUTER_OF] ?? 'null') as { projectName?: unknown } | null)?.projectName
    // Its text is read on a terminal.
    return typeof name === 'string' ? name.replace(/\p{C}/gu, '').trim().slice(0, 60) || null : null
  } catch { return null }
}

/** By id: its project, and whether it runs. One that is being ended has been saved, or given up, already. */
async function inCluster(kubectl: Kubectl): Promise<Map<string, { project: string | null; runs: boolean }>> {
  const spaces = await kubectl.list<Named>(OF_COMPUTERS)
  // Without one the cluster may not know what a virtual machine is.
  const machines = spaces.length ? await kubectl.list<Named>(['virtualmachineinstances.kubevirt.io', '-A']) : []
  return new Map(spaces.flatMap((space) => {
    const id = computerIdOf(space.metadata.name)
    const its = machines.find(m => m.metadata.namespace === space.metadata.name)
    const runs = !!its && !space.metadata.deletionTimestamp && !its.metadata.deletionTimestamp && !['Succeeded', 'Failed'].includes(its.status?.phase ?? '')
    return id ? [[id, { project: projectOn(space), runs }] as const] : []
  }))
}

/** null: it can't be told. The machine's own processes tell it too, for a cluster that does not answer. */
export async function runningComputers(ctx: Context): Promise<RunningComputer[] | null> {
  const cluster = installationOf(ctx.state).cluster
  if (!cluster || !ctx.machineItself) return []
  const [here, theirs] = await Promise.all([computersHere(ctx.machineItself).catch(() => null), inCluster(new Kubectl(ctx.machineItself)).catch(() => null)])
  if (theirs) {
    const unlisted = (here ?? []).filter(id => !theirs.has(id)).map(id => ({ id, project: null }))
    return [...[...theirs].filter(([, c]) => c.runs).map(([id, { project }]) => ({ id, project })), ...unlisted]
  }
  return here && !cluster.others?.length ? here.map(id => ({ id, project: null })) : null
}

function which(computers: RunningComputer[]): string {
  const projects = [...new Set(computers.flatMap(c => c.project ?? []))]
  const many = computers.length === 1 ? 'a Computer runs' : `${computers.length} Computers run`
  // A few, since a machine that is told why cuts a long reason.
  const named = projects.length > 4 ? [...projects.slice(0, 3), `${projects.length - 3} others`] : projects
  return projects.length ? `${many} there, for ${projects.length === 1 ? 'the project' : 'the projects'} ${new Intl.ListFormat('en-GB').format(named)}` : `${many} there`
}

/** Asked again just before anything is done, and once the site has stopped, after which none starts. */
export async function refuseWhileComputersRun(ctx: Context, { loseComputers, target }: { loseComputers?: LoseComputers; target: 'hq' | 'site' }, not: 'erased' | 'moved'): Promise<void> {
  const there = await runningComputers(ctx)
  const site = installed(ctx).site?.settings.name ?? ctx.machine.name
  const start = `${target === 'hq' ? 'HQ' : `The site ${site}`} was not ${not}: `
  if (!there) {
    if (loseComputers === 'untold') return
    throw new Refusal('conflict', `${start}whether a Computer runs there can't be told, and what one has not saved would be lost. Ask again to go on all the same.`)
  }
  const kept = there.filter(c => !Array.isArray(loseComputers) || !loseComputers.includes(c.id))
  if (!kept.length) return
  const one = kept.length === 1
  throw new Refusal('conflict', `${start}${which(kept)}, and what ${one ? 'it has' : 'they have'} not saved would be lost. To save it, release ${one ? 'it' : 'each'} in HQ first: open its project, choose Computers, then Release. To go on and lose it, ask again and say so.`)
}

/**
 * Once the site they were on has gone: nothing else would ever end them. A cluster that does not answer keeps what is
 * under way from nothing, since it may never answer again; gives what to say of it then, for a person to go on from.
 */
export async function endComputers(ctx: Context): Promise<string | null> {
  if (!installationOf(ctx.state).cluster || !ctx.machineItself) return null
  try {
    const kubectl = new Kubectl(ctx.machineItself)
    const names = (await kubectl.list<Named>(OF_COMPUTERS)).map(n => n.metadata.name)
    if (names.length) await kubectl.call(['delete', 'namespace', ...names, '--ignore-not-found', '--wait=false'])
    return null
  } catch (err) {
    ctx.log?.(`The site's Computers could not be ended: ${err instanceof Error ? err.message : String(err)}`)
    return `its cluster did not answer, so a Computer may still run on ${ctx.machine.name}. ${cmd('uninstall')} removes the cluster with all it holds`
  }
}
