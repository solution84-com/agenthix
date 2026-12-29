/**
 * A machine that left its Site while projects' files were on it keeps them, as when the Site's first machine was lost
 * and the Site came back on another one. Joining again, it says which it has, and the first machine gives it back the
 * name under which the Site looks for them, so the projects are there again as they were.
 */
import { homeFolder, isClusterNode, OLDER_COPIES, parseProjectIds, RESTORE_MAX_PROJECTS, type ClusterMachineFacts, type HomesList } from '@agenthix/core'
import type { Context } from '../service/context'
import { installationOf, recordKept } from '../state/installation'
import type { Machine } from './machine'

export type Kept = NonNullable<ClusterMachineFacts['keeps']>

/** Only those whose folder holds something: one that moved away leaves nothing. */
const PROJECTS = 'cd "$1/projects" 2>/dev/null || exit 0; for p in *; do [ -z "$(ls -A "$p" 2>/dev/null)" ] || echo "$p"; done'

export const projectsIn = async (machine: Machine, folder: string): Promise<string[]> => (await machine.script(PROJECTS, [folder])).split('\n').filter(Boolean)

/** The projects it has an older copy of. Each copy's folder is named by its project and when it was set aside. */
export const olderIn = async (machine: Machine, folder: string): Promise<string[]> =>
  [...new Set((await machine.script('ls -A "$1" 2>/dev/null || true', [`${folder}/${OLDER_COPIES}`])).split('\n').filter(Boolean).map(name => name.replace(/-\d+$/, '')))]

/** What this machine kept of a Site it was in; undefined when that is nothing. */
export async function keptHere(ctx: Context, machine: Machine): Promise<Kept | undefined> {
  const { kept } = installationOf(ctx.state)
  if (!kept) return undefined
  // One of them is enough for its old name, so neither a folder of another name nor very many keep it from it.
  const projects = parseProjectIds((await projectsIn(machine, kept.folder)).filter(id => parseProjectIds([id])).slice(0, RESTORE_MAX_PROJECTS))
  return projects ? { machine: kept.machine, projects } : undefined
}

/**
 * The name for a machine that joins. Its old one, when the Site still looks for a project there that this machine has;
 * else the lowest number that neither a machine has nor a project is looked for under, since the project would seem to
 * be there, with nothing in it. Nor one under which what a project left is still to be removed: on a machine of that name
 * it would be. The first machine is number 1.
 */
export function nameFor(namespace: string, taken: ReadonlySet<string>, homes: HomesList | null, keeps?: Kept): string {
  const known = homes?.machines ?? {}
  if (keeps && isClusterNode(keeps.machine) && !taken.has(keeps.machine) && known[keeps.machine]?.some(p => keeps.projects.includes(p))) return keeps.machine
  let n = 2
  while (taken.has(`${namespace}-${n}`) || known[`${namespace}-${n}`]?.length || homes?.left?.[`${namespace}-${n}`]?.length) n++
  return `${namespace}-${n}`
}

/**
 * What is remembered of its files by a machine that leaves. One that failed to join before `takeBack` still has them
 * where it kept them before, and nothing in the folder it was to have.
 */
export async function keptOnLeaving(ctx: Context, machine: Machine, now: { machine: string; folder: string }): Promise<{ machine: string; folder: string }> {
  const { kept } = installationOf(ctx.state)
  if (!kept || kept.folder === now.folder) return now
  const here = [...await projectsIn(machine, now.folder), ...await olderIn(machine, now.folder)]
  return here.length ? now : kept
}

/**
 * Before the machine's folder is made: what it kept goes into the folder it has now, whatever its name there. The Site
 * finds what it looks for on it, and sets aside the rest, which may be newer than what it has (homeUpkeep.ts).
 */
export async function takeBack(ctx: Context, machine: Machine, root: string, node: string): Promise<void> {
  const { kept } = installationOf(ctx.state)
  if (!kept) return
  const folder = homeFolder(root, '', node)
  if (folder !== kept.folder) {
    await machine.script('[ ! -d "$1" ] || { [ ! -e "$2" ] || { echo "$2 is there already" >&2; exit 1; }; install -d -m 0755 "$(dirname "$2")"; mv "$1" "$2"; }', [kept.folder, folder])
  }
  recordKept(ctx.state, null)
}
