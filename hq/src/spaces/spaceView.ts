/**
 * The one builder of a viewer's view of a space (spaces spec S16, S9a, S11, S13; R4, adr-0229). Every operation that
 * lists or names spaces builds its answer from `spaceViews`, so what a viewer sees of a space is decided here and
 * nowhere else.
 *
 * A space's projects are one filter for every viewer: the projects in it that the viewer may see listed
 * (`visibleProjectsFilter`). That alone gives S16's three rows, since only a space member is reached by a project open
 * to the space: a member sees those open to the space or the organisation and the private ones they are in; someone
 * in one of its projects sees their own and those open to the organisation; someone in neither sees only those open
 * to the organisation. What the standing adds is only which sections exist, and whether a count of its people does.
 * A private project the viewer is not in is never named or counted (S13), except to an org admin, who is given its
 * facts (S9b) for exactly the projects they cannot see, and nothing of its work.
 *
 * Only team spaces and the viewer's own person space are ever read: another person's space is never built (S2).
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { ProjectAccessLevel, ProjectRole, SpaceRole, SpaceView } from '@agenthix/core'
import { visibleProjectsFilter, isOrgAdmin } from '../projects/membership'
import { orgAdminProjectFacts, type OrgAdminProjectFact } from '../projects/orgAdminFacts'
import { ACTIVE_PERSON, peopleByIds } from '../server/identity/people'
import { hideOtherVisitors } from '../demo/visitors'

export type SpaceSection = 'overview' | 'projects' | 'people' | 'settings'

/** A project as a space's Overview, Projects and landing page show it (N10, N13). */
export type SpaceProjectCard = {
  id: string
  key: string
  name: string
  accessLevel: ProjectAccessLevel
  startsOn: Date | null
  finishesOn: Date | null
  /** Set while it is closed; a screen folds it under Closed. */
  closedAt: Date | null
  isMember: boolean
  /** Their role, where they were added. */
  myRole: ProjectRole | null
  /** Open to the viewer and they are not in it: they may join in one step (adr-0099). */
  joinable: boolean
}

/**
 * One viewer's view of one space. The fields after `projects` are present only in the views S16 gives them to:
 * `peopleCount` to a team space's members, `defaultSiteId` to those with its Settings (members and org admins),
 * `facts` to an org admin. The neither view (the landing page) carries no count of any kind.
 */
export type SpaceViewOf = SpaceView & {
  sections: SpaceSection[]
  projects: SpaceProjectCard[]
  peopleCount?: number
  defaultSiteId?: string | null
  facts?: OrgAdminProjectFact[]
}

const SECTIONS: Record<SpaceView['standing'] | 'person', SpaceSection[]> = {
  member: ['overview', 'projects', 'people', 'settings'],
  orgAdmin: ['overview', 'projects', 'settings'],
  throughProject: ['overview', 'projects'],
  neither: ['overview'],
  person: ['overview', 'projects', 'settings'],
}

const CARD_SELECT = {
  id: true, key: true, name: true, accessLevel: true, personalOwnerId: true, spaceId: true,
  startsOn: true, finishesOn: true, closedAt: true,
} as const

/** The spaces a viewer may have a view of: every team space, and their own person space. */
export function viewableSpaces(viewerId: string): Prisma.SpaceWhereInput {
  return { OR: [{ kind: 'TEAM' }, { kind: 'PERSON', personOwnerId: viewerId }] }
}

/** How many people each team space has, for the spaces the viewer is a member of (S12: never a project's members). */
async function peopleCountsIn(spaceIds: string[], shownPeople: Prisma.UserWhereInput): Promise<Map<string, number>> {
  if (spaceIds.length === 0) return new Map()
  const groups = await prisma.spaceMember.groupBy({
    by: ['spaceId'], where: { spaceId: { in: spaceIds }, user: shownPeople }, _count: { _all: true },
  })
  return new Map(groups.map(g => [g.spaceId, g._count._all]))
}

/**
 * The viewer's view of each space `where` names, by name. `facts: false` leaves an org admin's facts out, for an
 * answer that never shows them (a list of spaces).
 */
export async function spaceViews(
  viewerId: string,
  where: Prisma.SpaceWhereInput = {},
  opts: { facts: boolean } = { facts: true },
): Promise<SpaceViewOf[]> {
  const spaces = await prisma.space.findMany({
    where: { AND: [viewableSpaces(viewerId), where] },
    select: { id: true, name: true, key: true, description: true, kind: true, defaultSiteId: true },
    orderBy: { name: 'asc' },
  })
  if (spaces.length === 0) return []
  const ids = spaces.map(s => s.id)
  const shownPeople = { ...ACTIVE_PERSON, ...hideOtherVisitors(viewerId) }
  const [orgAdmin, projects, roles, adminRows] = await Promise.all([
    isOrgAdmin(viewerId),
    prisma.project.findMany({
      where: { AND: [{ spaceId: { in: ids } }, visibleProjectsFilter(viewerId)] },
      select: { ...CARD_SELECT, members: { where: { userId: viewerId }, select: { role: true } } },
      orderBy: { name: 'asc' },
    }),
    prisma.spaceMember.findMany({ where: { userId: viewerId, spaceId: { in: ids } }, select: { spaceId: true, role: true } }),
    prisma.spaceMember.findMany({
      where: { spaceId: { in: ids }, role: 'ADMIN', user: shownPeople },
      select: { spaceId: true, userId: true },
      orderBy: { createdAt: 'asc' },
    }),
  ])
  const roleIn = new Map<string, SpaceRole>(roles.map(r => [r.spaceId, r.role]))
  const memberOf = spaces.filter(s => s.kind === 'TEAM' && roleIn.has(s.id)).map(s => s.id)
  const teamIds = spaces.filter(s => s.kind === 'TEAM').map(s => s.id)
  const [people, peopleCounts, facts] = await Promise.all([
    peopleByIds(adminRows.map(r => r.userId)),
    peopleCountsIn(memberOf, shownPeople),
    orgAdmin && opts.facts && teamIds.length
      ? orgAdminProjectFacts(viewerId, { spaceId: { in: teamIds }, id: { notIn: projects.map(p => p.id) } })
      : Promise.resolve([]),
  ])
  const countIn = peopleCounts

  return spaces.map((space): SpaceViewOf => {
    const cards = projects.filter(p => p.spaceId === space.id).map((p): SpaceProjectCard => {
      const isMember = p.personalOwnerId ? p.personalOwnerId === viewerId : p.members.length > 0
      return {
        id: p.id, key: p.key, name: p.name,
        accessLevel: p.personalOwnerId ? 'PRIVATE' : p.accessLevel,
        startsOn: p.startsOn, finishesOn: p.finishesOn, closedAt: p.closedAt,
        isMember, myRole: p.members[0]?.role ?? null,
        // Nobody joins a project by themselves (adr-0232). Kept for a page loaded before the upgrade.
        joinable: false,
      }
    })
    const myRole = space.kind === 'TEAM' ? roleIn.get(space.id) ?? null : null
    const standing: SpaceView['standing'] = space.kind === 'PERSON' || myRole
      ? 'member'
      : orgAdmin ? 'orgAdmin' : cards.some(c => c.isMember) ? 'throughProject' : 'neither'
    const view: SpaceViewOf = {
      id: space.id, name: space.name, key: space.key, kind: space.kind, description: space.description,
      standing, myRole,
      admins: adminRows.filter(r => r.spaceId === space.id).map(r => people.get(r.userId)!),
      sections: SECTIONS[space.kind === 'PERSON' ? 'person' : standing],
      projects: cards,
    }
    if (space.kind === 'TEAM' && myRole) view.peopleCount = countIn.get(space.id) ?? 0
    if (space.kind === 'TEAM' && (myRole || orgAdmin)) view.defaultSiteId = space.defaultSiteId
    if (space.kind === 'TEAM' && orgAdmin && opts.facts) view.facts = facts.filter(f => f.space.id === space.id)
    return view
  })
}
