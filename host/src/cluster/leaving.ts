/**
 * A machine made ready to leave its Site: closed to new work, then marked, for which the Site moves the projects it
 * keeps to other machines (site/src/server/homes/homeUpkeep.ts) and writes down which are left, or why they can't go.
 * The mark is in the cluster, so it holds whichever part starts again meanwhile.
 */
import {
  COMPUTER_KIND, computerIdOf, computerNamespace, homeFolder, HOMES_FILE, homesList, LEAVING_ANNOTATION, parseHomes,
  type CannotLeave, type HomesList, type MachineLeaving, type MachineStays, type MovingNow,
} from '@agenthix/core'
import { Refusal } from '../owner/results'
import { projectsIn } from './kept'
import type { Kubectl } from './kubectl'
import { KIND_LABEL } from './siteRules'

/** Runs that are on it get this long to end. The Site starts the others again elsewhere. */
const RUNS_WAIT_MS = 10 * 60_000

type Node = { metadata: { name: string; annotations?: Record<string, string> }; status?: { conditions?: { type: string; status: string }[] } }
type Pod = { metadata: { namespace: string }; status?: { phase?: string } }
type Computer = { metadata: { namespace: string; name: string; deletionTimestamp?: string }; spec?: { nodeSelector?: Record<string, string> }; status?: { phase?: string; nodeName?: string } }
type There = { id: string; endingSince: string | null }

/** One that is being ended is waited for this long, since its machine clears it itself. After that it holds nothing up. */
const ENDING_WAIT_MS = 2 * 60_000

/** `must`: the Site has further machines, for which it writes the list as it starts, so without one nothing is known. */
export async function homesOf(kubectl: Kubectl, root: string, must = false): Promise<HomesList | null> {
  const list = await kubectl.machine.script('[ ! -e "$1" ] || cat "$1"', [`${root}/${HOMES_FILE}`])
  return list || must ? parseHomes(list) : parseHomes(homesList({ machines: {} }))
}

export function projectsOn(homes: HomesList | null, node: string): string[] {
  if (!homes) throw new Refusal('failed', `Whether ${node} keeps a project's files can't be told. Try again in a few minutes.`)
  return homes.machines[node] ?? []
}

export async function stays(kubectl: Kubectl, node: string): Promise<void> {
  if (!(await kubectl.list<Node>(['nodes'])).some(n => n.metadata.name === node)) return
  await kubectl.call(['annotate', 'node', node, `${LEAVING_ANNOTATION}-`])
  await kubectl.call(['uncordon', node])
}

const WHY = {
  room: "None of the Site's other machines has the space for all the projects whose files are on it. Free some space, or add a machine, then try again.",
  silent: "It isn't answering, and the files of some projects are only on it. Start it again, then try again.",
  // Said after the project's name.
  full: 'could not be moved: the disk of the machine it was copied to became full. Free some space there, or add a machine, then try again.',
  different: 'could not be moved: twice, its copy was not the same as the files here. The disk of one of the machines may be failing. Check both, then try again.',
  // Before its move or after it, so neither says that it didn't move.
  backup: 'could not be backed up, and a machine leaves only once the projects that were on it have a backup elsewhere.',
  backupRoom: 'could not be backed up: no other machine has the space for its backup. Free some space, or add a machine, then try again.',
  failed: 'could not be moved, after two tries. The logs of the Site say why. Put that right, then try again.',
} as const satisfies Record<CannotLeave, string>

/**
 * What is still on it, or, once it can go, the Computers that end with it. Refused when it can't be emptied, and then it
 * stays as it was. A Computer is waited for without end: whether its work can still be saved, hq knows (`computers.release`).
 */
export async function readyToLeave(kubectl: Kubectl, node: string, root: string, now: Date, lose: readonly string[] = []): Promise<{ leaving: MachineLeaving } | { stays: MachineStays } | { endsWithIt: string[]; answers: boolean }> {
  const nodes = await kubectl.list<Node>(['nodes'])
  const its = nodes.find(n => n.metadata.name === node)
  let asked = its?.metadata.annotations?.[LEAVING_ANNOTATION]
  if (its && !asked) {
    // Each would count on the others for its projects, and for the Site's own backup.
    const other = nodes.find(n => n.metadata.name !== node && n.metadata.annotations?.[LEAVING_ANNOTATION])?.metadata.name
    if (other) throw new Refusal('conflict', `${other} is leaving the Site, and one machine leaves at a time. Wait until it has left, or keep it in the Site, then try again. Nothing was changed.`)
    asked = now.toISOString()
    // Closed first: the Site writes a machine down before it gives it a project, then looks whether it still may.
    await kubectl.call(['cordon', node])
    await kubectl.call(['annotate', 'node', node, `${LEAVING_ANNOTATION}=${asked}`])
  }
  const refuse = async (why: string): Promise<never> => {
    if (its) await stays(kubectl, node)
    throw new Refusal('conflict', `${why} It stays in the Site.`)
  }
  const homes = await homesOf(kubectl, root, !!its)
  if (!homes) return refuse("Whether it keeps a project's files can't be told. Try again in a few minutes.")
  const projects = projectsOn(homes, node).length
  const answers = !!its?.status?.conditions?.some(c => c.type === 'Ready' && c.status === 'True')
  const left = homes.left?.[node] ?? []
  // Of the last two, what the projects left on it is the only copy on another machine than their own, so it stays as it is.
  const leftStays = nodes.length === 2
  // A machine that is off can't be cleared, and what a project left there is not where it is kept.
  const oldCopies = answers && !leftStays ? left.length : 0
  const no = homes.cannotLeave?.find(s => s.machine === node && s.asked === asked)
  if (projects && !its) return refuse(WHY.silent)
  if ((projects || oldCopies) && no?.project) {
    await stays(kubectl, node)
    return { stays: { project: no.project, why: `${WHY[no.why]}${no.file ? ` This file can't be read: ${no.file}. Fix its permissions or delete it, then try again.` : no.why === 'backup' ? " The Site's page says why, or else the logs of the Site or of the host service on its first machine do. Put that right, then try again." : ''} The machine stays in the Site.` } }
  }
  if (projects && no) return refuse(WHY[no.why])
  const runs = answers ? await runsOn(kubectl, node) : 0
  const there = await computersOn(kubectl, node).catch(() => refuse("Whether a Computer runs on it can't be told. Try again in a few minutes."))
  const over = ({ endingSince }: There) => endingSince !== null && (!answers || now.getTime() - Date.parse(endingSince) > ENDING_WAIT_MS)
  // One whose machine the cluster no longer has, as after a removal that stopped halfway, has already ended.
  const computers = !its ? [] : there.filter(c => !lose.includes(c.id) && !over(c)).map(c => c.id)
  const waitsForRuns = runs > 0 && now.getTime() - Date.parse(asked!) < RUNS_WAIT_MS
  const moving = homes.moving?.from === node ? withoutFrom(homes.moving) : null
  if (projects || oldCopies || computers.length || waitsForRuns) return { leaving: { projects, runs, computers, answers, ...(oldCopies ? { oldCopies } : {}), ...(moving ? { moving } : {}) } }
  // The list says what should be there. What is there decides.
  if (its && answers) {
    const more = (await filesOn(kubectl, root, node).catch(() => refuse("Whether files of a project are still on it can't be read. Try again in a few minutes."))).filter(p => !leftStays || !left.includes(p))
    if (more.length) return refuse(`Files of ${more.length === 1 ? 'a project' : `${more.length} projects`} are still on it, which no list of the Site names. They may be the only copy, so leave them where they are. The Site usually sets such files aside by itself, so try again in a few minutes. If this comes back, look in the Site's logs for what keeps it from that.`)
  }
  return { endsWithIt: there.map(c => c.id), answers }
}

const withoutFrom = ({ from: _, ...its }: MovingNow) => its

/** The projects with files in a further machine's folder, read where the first machine has it mounted. */
async function filesOn({ machine }: Kubectl, root: string, node: string): Promise<string[]> {
  const folder = homeFolder(root, '', node)
  await machine.ok(['mountpoint', '-q', folder])
  return projectsIn(machine, folder)
}

/** The Computers a machine has, one that is still starting or being ended included. */
export async function computersOn(kubectl: Kubectl, node: string): Promise<There[]> {
  // Without one the cluster may not know what a virtual machine is.
  if (!(await kubectl.list(['namespaces', '-l', `${KIND_LABEL}=${COMPUTER_KIND}`])).length) return []
  const all = await kubectl.list<Computer>(['virtualmachineinstances.kubevirt.io', '-A'])
  return all.filter(c => (c.spec?.nodeSelector?.['kubernetes.io/hostname'] === node || c.status?.nodeName === node) && !['Succeeded', 'Failed'].includes(c.status?.phase ?? ''))
    .flatMap((c) => {
      const id = computerIdOf(c.metadata.namespace)
      return id ? [{ id, endingSince: c.metadata.deletionTimestamp ?? null }] : []
    })
}

/**
 * Clears Computers whose machine is out. What KubeVirt marked them with is taken off first: it waits for that machine to
 * clear them, which it does no more, and they would keep their namespaces, and KubeVirt itself, for good.
 */
export async function forgetComputers(kubectl: Kubectl, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    const namespace = computerNamespace(id)
    const its = ['-n', namespace, 'virtualmachineinstances.kubevirt.io', '--all'] as const
    await kubectl.call(['delete', ...its, '--ignore-not-found', '--wait=false'])
    for (const { metadata: { name } } of await kubectl.list<Computer>(its.slice(0, 3))) {
      await kubectl.call(['-n', namespace, 'patch', 'virtualmachineinstances.kubevirt.io', name, '--type=merge', '-p', '{"metadata":{"finalizers":null}}']).catch((err: unknown) => {
        if (!/not found/i.test(String(err))) throw err
      })
    }
    await kubectl.call(['delete', 'namespace', namespace, '--ignore-not-found', '--wait=false'])
  }
}

async function runsOn(kubectl: Kubectl, node: string): Promise<number> {
  const theirs = new Set((await kubectl.list<{ metadata: { name: string } }>(['namespaces', '-l', `${KIND_LABEL}=runs`])).map(n => n.metadata.name))
  const pods = await kubectl.list<Pod>(['pods', '-A', '--field-selector', `spec.nodeName=${node}`])
  return pods.filter(p => theirs.has(p.metadata.namespace) && ['Pending', 'Running'].includes(p.status?.phase ?? '')).length
}
