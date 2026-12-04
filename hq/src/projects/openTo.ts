/**
 * The one check of "open" (spaces spec S14, S15; adr-0099 as amended): whether a person who is not a project's member
 * may see what it is and join it in one step. Open to the organisation reaches everyone in it; open to the space
 * reaches the members of the project's own space (a `SpaceMember` row, so someone in another of the space's projects
 * is not reached); private reaches nobody. A personal project is never open, whatever its stored level, and is
 * checked first. Being open never opens a project's work: that is membership (`membership.ts`).
 *
 * `isOpenTo` answers for one project, `openToFilter` is the same rule as a Prisma `where`. Both answer for a person in
 * the organisation: a person who has left has no session to ask with (adr-0100). Nothing else in hq compares an access
 * level with `OPEN`; a repository check keeps it that way (`__tests__/openToOnly.test.ts`). A check that needs
 * privacy asks `isPrivate`, never "is not open".
 */
import type { Prisma } from '@prisma/client'
import type { ProjectAccessLevel } from '@agenthix/core'
import { isSpaceMember } from '../spaces/spaceMembership'

/** What the check reads of a project. */
export type OpenToProject = { accessLevel: ProjectAccessLevel; personalOwnerId: string | null; spaceId: string }

/** The columns to select for `isOpenTo`. */
export const OPEN_TO_SELECT = { accessLevel: true, personalOwnerId: true, spaceId: true } as const

export async function isOpenTo(project: OpenToProject, viewerId: string): Promise<boolean> {
  if (project.personalOwnerId !== null) return false
  if (isOpenToOrganisation(project)) return true
  if (project.accessLevel !== 'SPACE') return false
  return isSpaceMember(project.spaceId, viewerId)
}

/** Whether everyone in the organisation may see the project, whoever asks: the first case of `isOpenTo`. */
export function isOpenToOrganisation(project: Pick<OpenToProject, 'accessLevel' | 'personalOwnerId'>): boolean {
  return project.personalOwnerId === null && project.accessLevel === 'OPEN'
}

/** The projects open to this person, as a `where`: the same rule as `isOpenTo`. */
export function openToFilter(viewerId: string): Prisma.ProjectWhereInput {
  return {
    personalOwnerId: null,
    OR: [
      { accessLevel: 'OPEN' },
      { accessLevel: 'SPACE', space: { members: { some: { userId: viewerId } } } },
    ],
  }
}

/** Whether a project is closed to everyone but its members: private, or a person's own. */
export function isPrivate(project: Pick<OpenToProject, 'accessLevel' | 'personalOwnerId'>): boolean {
  return project.personalOwnerId !== null || project.accessLevel === 'PRIVATE'
}
