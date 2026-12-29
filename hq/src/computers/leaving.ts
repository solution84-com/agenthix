/**
 * Computers on a machine a fleet admin takes out of its site (console/src/join/removeMachine.ts): each is released, its
 * work saved first as at any release, and the Fleet Console is told of those whose work can't be. It asks again until
 * they have ended, and the machine is not out before.
 */
import { prisma } from 'wasp/server'
import type { ComputerThere } from '@agenthix/core'
import { namesForFleetAdmin } from '../fleet/projectName'
import { usernames } from '../projects/onBehalfOfOperations'
import { NOT_ENDED, releaseComputer } from './line'
import { nudgeComputers } from './nudge'
import { siteInStep, type SiteAsk } from './turns'

export async function computersThere(ids: string[], readerId: string): Promise<ComputerThere[]> {
  const rows = await prisma.computer.findMany({ where: { id: { in: ids } }, orderBy: { askedAt: 'asc' }, include: { project: { select: { id: true, name: true, personalOwnerId: true } } } })
  const [people, names] = await Promise.all([usernames(rows.map(r => r.askedForUserId)), namesForFleetAdmin(readerId, rows.map(r => r.project))])
  return rows.map(r => ({
    id: r.id, project: names.get(r.project.id)!, person: people.get(r.askedForUserId) ?? null,
    problem: r.state === 'ENDING' && !r.savedAt && !r.endAnyway ? r.saveProblem : null,
  }))
}

/** Read before projects are deleted, whose Computers' rows go with them. What it answers ends those on their sites afterwards. */
export async function computersOfProjects(projectIds: string[]): Promise<(ask?: SiteAsk) => Promise<void>> {
  const rows = await prisma.computer.findMany({
    where: { projectId: { in: projectIds }, state: { in: NOT_ENDED } }, distinct: ['executionSiteId'], select: { executionSite: { select: { id: true, siteId: true } } },
  })
  return async (ask) => {
    // Twice, since a pass that is under way may have looked before they were gone.
    for (const _ of [1, 2]) await Promise.all(rows.map(r => siteInStep(r.executionSite, ask)))
  }
}

/** `since`: when the machine was asked to leave. */
export async function releaseThose(ids: string[], since: Date, byUserId: string): Promise<ComputerThere[]> {
  const rows = await prisma.computer.findMany({ where: { id: { in: ids } }, select: { id: true, state: true, executionSite: { select: { id: true, siteId: true } } } })
  for (const { id, state } of rows) if (state === 'STARTING' || state === 'RUNNING') await releaseComputer(id, 'machineLeaves', byUserId)
  // What failed before may have been put right since, and is tried again at once rather than held against the machine.
  const { count } = await prisma.computer.updateMany({
    where: { id: { in: ids }, state: 'ENDING', savedAt: null, saveProblem: { not: null }, saveTriedAt: { lt: since } }, data: { saveProblem: null, saveTriedAt: null },
  })
  if (count) nudgeComputers()
  // Ended here and still there: a pass goes only over sites with Computers that have not ended.
  const sites = new Map(rows.filter(r => r.state === 'ENDED').map(r => [r.executionSite.id, r.executionSite]))
  for (const site of sites.values()) void siteInStep(site)
  // One with no row here was a deleted project's, and which site has it is no longer known.
  if (rows.length < new Set(ids).size) for (const site of await prisma.executionSite.findMany({ where: { status: { not: 'REVOKED' } }, select: { id: true, siteId: true } })) void siteInStep(site)
  return computersThere(ids, byUserId)
}
