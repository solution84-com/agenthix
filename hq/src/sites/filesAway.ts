/**
 * The projects whose files a site can't reach, and those locked while their files move to another of its machines, as
 * its last health report has them. Members are told of the files, and fleet admins which machines it is about.
 */
import { prisma } from 'wasp/server'
import { parseSiteHealth, type MachineAway, type ProjectLock } from '@agenthix/core'

type ReportedSite = { status: string; health: unknown }

/** None for a site that is away itself: its report says how it was, and all of its projects wait for it. */
export function machinesAwayOf(site: ReportedSite | null | undefined): MachineAway[] {
  return site?.status === 'ONLINE' ? parseSiteHealth(site.health)?.machinesAway ?? [] : []
}

export function filesAwayOf(site: ReportedSite | null | undefined, projectId: string): MachineAway | null {
  return machinesAwayOf(site).find(m => m.projectIds.includes(projectId)) ?? null
}

/** `since`: locked now. `until`: not yet, new runs wait and those at work have until then. */
export function lockOf(site: ReportedSite | null | undefined, projectId: string): ProjectLock | null {
  return locksOf(site).find(l => l.project === projectId) ?? null
}

function locksOf(site: ReportedSite | null | undefined): ProjectLock[] {
  return site?.status === 'ONLINE' ? parseSiteHealth(site.health)?.projectLocks ?? [] : []
}

const reported = (siteId: string) => prisma.executionSite.findUnique({ where: { siteId }, select: { status: true, health: true } })

/** The projects in which the site starts no run now, though it answers. */
export async function projectsHeldOn(siteId: string): Promise<string[]> {
  const site = await reported(siteId)
  return [...machinesAwayOf(site).flatMap(m => m.projectIds), ...locksOf(site).map(l => l.project)]
}

export async function isLockedOn(siteId: string, projectId: string): Promise<boolean> {
  return lockOf(await reported(siteId), projectId) !== null
}
