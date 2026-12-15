/**
 * Which projects' work a list panel may name (places.md L13; R3). A panel lists a project's work, so a project is in
 * only when the viewer is in it (`entitledProjectsFilter`, the rule every list of work across projects reads), and only
 * when it is also one they may see listed (`visibleProjectsFilter`, unit 1's filter every list of spaces' projects is
 * built from), in a space they may have a view of (`viewableSpaces`). A private project's items reach its members
 * alone; an open project they have not joined lists nothing; an org admin and a space admin are given what their own
 * memberships give, and nothing more.
 */
import type { Prisma } from '@prisma/client'
import { entitledProjectsFilter, visibleProjectsFilter } from '../projects/membership'
import { addedToProjectsFilter } from '../projects/taskAccess'
import { viewableSpaces } from '../spaces/spaceView'

/** The projects whose work a panel may list for this viewer. */
export function panelProjectFilter(viewerId: string): Prisma.ProjectWhereInput {
  return { AND: [entitledProjectsFilter(viewerId), visibleProjectsFilter(viewerId), { space: viewableSpaces(viewerId) }] }
}

/** The projects whose tasks a panel may list for this viewer: those they were added to, in any role. */
export function panelTasksFilter(viewerId: string): Prisma.ProjectWhereInput {
  return { AND: [addedToProjectsFilter(viewerId), visibleProjectsFilter(viewerId), { space: viewableSpaces(viewerId) }] }
}
