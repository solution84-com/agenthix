/**
 * Computers that run on a site and hq has no row for. A row goes only with its project, so where the project is still
 * here hq was restored from a backup older than the Computer: it is taken back, or its work would be lost unsaved.
 */
import { prisma } from 'wasp/server'
import type { ComputerOnSite } from '@agenthix/core'
import { isActivePerson } from '../server/identity/people'
import { mayWorkInProject } from '../projects/membership'
import { displaySiteName } from '../shared/siteName'
import { hqRestoredFrom, RESTORE_NOTIFICATION_TYPES, tellAdminsOnce } from '../sites/restoreReconcile'
import { unrecognisedComputersNotice } from '../sites/restoreCompare'

type Site = { id: string; siteId: string }
const HASH = /^[0-9a-f]{64}$/

/** The hash of the secret the Computer made, when what the site says is one. */
export const secretHashOf = (c: ComputerOnSite): string | null => (typeof c.of?.secretHash === 'string' && HASH.test(c.of.secretHash) ? c.of.secretHash : null)

/** False when its project isn't one hq has on this site. Who may use it is the project's own rules, as for any. */
export async function takenBack(site: Site, c: ComputerOnSite): Promise<boolean> {
  const { projectId, forUserId, environment, startedAt } = c.of ?? {}
  if (typeof projectId !== 'string' || !(await prisma.project.count({ where: { id: projectId, executionSiteId: site.id } }))) return false
  const theirs = typeof forUserId === 'string' && await isActivePerson(forUserId) && await mayWorkInProject(projectId, forUserId)
  const began = new Date(typeof startedAt === 'string' ? startedAt : NaN)
  const at = Number.isNaN(began.getTime()) ? new Date() : began
  const given = typeof environment === 'string' && environment.length <= 200 ? environment : null
  await prisma.computer.create({
    data: {
      id: c.computerId, projectId, executionSiteId: site.id, state: c.state === 'running' ? 'RUNNING' : 'STARTING',
      // Nobody, where the person is unknown or no longer works in the project.
      askedForUserId: theirs ? forUserId! : '',
      askedAt: at, startingAt: new Date(), startedAt: c.state === 'running' ? at : null, lastUsedAt: new Date(), machine: c.machine,
      secretHash: secretHashOf(c), environment: given, environmentAt: given === null ? null : at,
    },
  })
  return true
}

/** True when a restored hq can't tell whose they are: they are left running, and the organisation's admins told once. */
export async function leftRunning(site: Site, unknown: ComputerOnSite[]): Promise<boolean> {
  if (!hqRestoredFrom()) return false
  if (!unknown.length) return true
  const row = await prisma.executionSite.findUniqueOrThrow({ where: { id: site.id }, select: { siteId: true, label: true, isDefault: true } })
  const ids = unknown.map(c => c.computerId).sort().join(',')
  await tellAdminsOnce(RESTORE_NOTIFICATION_TYPES.unrecognised, `${site.id}:computers:${ids}`, unrecognisedComputersNotice(displaySiteName(row), unknown.length))
  return true
}
