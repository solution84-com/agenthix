/**
 * What deleting a project, or erasing a person with theirs, leaves on the machines of a site of several: older copies of
 * the files, which nothing removes, and whatever a machine keeps that doesn't answer. As the site's last health report
 * has them, so they are asked for before the projects go. Machines are named to admins alone.
 */
import { prisma } from 'wasp/server'
import { parseSiteHealth } from '@agenthix/core'
import { requireRole } from '../server/identity/requireRole'
import { requireMayDeleteProject } from '../projects/personalProject'

type Ctx = { user?: { id: string } | null }
/** `unknown`: a site that isn't connected, or hasn't reported yet, may have more than its last report says. */
type Copies = { on: string[]; silent: string[]; unknown?: boolean }

const several = (names: string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

/** A sentence or two for each; none when nothing stays. `whose`: such as "the project's". */
export function staysWords({ on, silent, unknown }: Copies, whose: string, named: boolean): string[] {
  const some = "one or more of the site's machines"
  return [
    ...(on.length ? [`Older copies of ${whose} files stay on ${named ? several(on) : some}. Nothing removes them by itself: a machine admin deletes them by hand, in the machine's older-copies folder.`] : []),
    ...(silent.length ? [`${named ? several(silent) : 'O' + some.slice(1)} ${named && silent.length === 1 ? "isn't" : "aren't"} answering, and may keep a copy of ${whose} files. It stays there until it is deleted by hand.`] : []),
    ...(unknown ? [`The site isn't connected to HQ, so it can't be said for certain where copies of ${whose} files stay.`] : []),
  ]
}

export async function copiesOf(projectIds: string[]): Promise<Copies> {
  const projects = await prisma.project.findMany({ where: { id: { in: projectIds } }, select: { id: true, executionSite: { select: { status: true, health: true } } } })
  const [on, silent] = [new Set<string>(), new Set<string>()]
  let unknown = false
  for (const { id, executionSite } of projects) {
    const health = parseSiteHealth(executionSite?.health)
    const older = health?.olderCopies
    if (executionSite && (executionSite.status === 'OFFLINE' || !health)) unknown = true
    for (const { machine, projectIds: its } of older?.on ?? []) if (its.includes(id)) on.add(machine)
    for (const machine of older?.silent ?? []) silent.add(machine)
  }
  // One that is known to have a copy needs no "may".
  return { on: [...on].sort(), silent: [...silent].filter(m => !on.has(m)).sort(), unknown }
}

const isAdmin = (context: Ctx): Promise<boolean> => requireRole(context, 'ADMIN', 'Naming machines').then(() => true, () => false)

export const projectFilesThatStay = async (projectId: string, context: Ctx): Promise<string[]> =>
  staysWords(await copiesOf([projectId]), "the project's", await isAdmin(context))

export async function personFilesThatStay(userId: string): Promise<string[]> {
  const own = await prisma.project.findMany({ where: { personalOwnerId: userId }, select: { id: true } })
  return staysWords(await copiesOf(own.map(p => p.id)), "their projects'", true)
}

export const getFilesThatStay = async (of: { projectId: string } | { userId: string }, context: Ctx): Promise<string[]> => {
  if ('projectId' in of) {
    await requireMayDeleteProject(context, of.projectId)
    return projectFilesThatStay(of.projectId, context)
  }
  await requireRole(context, 'ADMIN', 'Reading what erasing a person leaves')
  return personFilesThatStay(of.userId)
}
