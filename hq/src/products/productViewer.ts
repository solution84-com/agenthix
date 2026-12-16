import type { Prisma } from '@prisma/client'
import { visibleProjectsFilter } from '../projects/membership'

/**
 * Whose eyes the projects under a product or program are seen through. A
 * product and a program are org structure and everyone may see them; what
 * hangs under them are projects, and a private project's name, key,
 * description, task counts and states are not for anyone off its member list
 * (spec §6.4, SC-402). An open project is listed to everyone, as its preview is
 * (adr-0099). `null` sees every project; no caller passes it today.
 * A person's connection sees its person's projects, narrowed to its own
 * project list when it has one (adr-0090).
 *
 * A run confined to one project (an unattended task run) sees
 * that project and nothing else, mirroring `requireProjectScope`; one with no
 * project sees none.
 */
export type ProjectViewer =
  | { userId: string; onlyProjectIds?: readonly string[] | null }
  | { projectId: string | null }
  | null

export function projectsVisibleTo(viewer: ProjectViewer): Prisma.ProjectWhereInput {
  if (viewer === null) return {}
  if ('projectId' in viewer) return { id: viewer.projectId === null ? { in: [] } : viewer.projectId }
  if (!viewer.onlyProjectIds) return visibleProjectsFilter(viewer.userId)
  return { AND: [visibleProjectsFilter(viewer.userId), { id: { in: [...viewer.onlyProjectIds] } }] }
}
