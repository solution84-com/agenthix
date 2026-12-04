/**
 * Org admins see that every project exists (spaces spec S9b): for each project that is not personal and that they are
 * not in, its name, key, space, admins, member count and when it was last active. Never its work, its other members'
 * names, its description, agents or counts of work: those wait until they take it over (`takeOver.ts`). A person's
 * own projects are never here.
 *
 * `orgAdminProjectFacts` is the one function that builds these facts; both queries and any later list of a space's
 * projects for an org admin call it. Everything is hq's own records, so no site is asked.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { GetOrgAdminProjectFacts, GetProjectFacts } from 'wasp/server/operations'
import { requireRole } from '../server/identity/requireRole'
import { ACTIVE_PERSON, peopleByIds } from '../server/identity/people'
import { hideOtherVisitors } from '../demo/visitors'
import type { PersonSummary } from '../server/identity/personSummary'

type Ctx = { user?: { id: string } | null }

export type OrgAdminProjectFact = {
  id: string
  key: string
  name: string
  space: { id: string; key: string; name: string }
  admins: PersonSummary[]
  memberCount: number
  /** The latest change to the project, a task in it or a run in it; never what changed. */
  lastActivityAt: Date
  /** Set while it is closed (S18), so a list folds it under Closed. */
  closedAt: Date | null
}

export const ORG_ADMIN_FACTS_REFUSAL = 'Only an organisation admin sees the projects they are not in.'

/**
 * The facts of the projects `where` names that the viewer is not in, personal projects and projects in a person
 * space never among them. The caller has checked that the viewer is an org admin.
 */
export async function orgAdminProjectFacts(
  viewerId: string,
  where: Prisma.ProjectWhereInput = {},
): Promise<OrgAdminProjectFact[]> {
  const projects = await prisma.project.findMany({
    where: {
      AND: [
        { personalOwnerId: null, space: { kind: 'TEAM' }, members: { none: { userId: viewerId } } },
        where,
      ],
    },
    select: {
      id: true, key: true, name: true, updatedAt: true, closedAt: true,
      space: { select: { id: true, key: true, name: true } },
    },
    orderBy: { name: 'asc' },
  })
  if (projects.length === 0) return []
  const ids = projects.map(p => p.id)
  const active = { ...ACTIVE_PERSON, ...hideOtherVisitors(viewerId) }
  const [adminRows, memberCounts, touched, ran] = await Promise.all([
    prisma.projectMember.findMany({
      where: { projectId: { in: ids }, role: 'ADMIN', user: active },
      select: { projectId: true, userId: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.projectMember.groupBy({ by: ['projectId'], where: { projectId: { in: ids }, user: active }, _count: { _all: true } }),
    prisma.task.groupBy({ by: ['projectId'], where: { projectId: { in: ids } }, _max: { updatedAt: true } }),
    prisma.agentSession.groupBy({
      by: ['primaryOwnerId'],
      where: { primaryOwnerType: 'project', primaryOwnerId: { in: ids } },
      _max: { updatedAt: true },
    }),
  ])
  const people = await peopleByIds(adminRows.map(r => r.userId))
  const countOf = new Map(memberCounts.map(g => [g.projectId, g._count._all]))
  const touchedAt = new Map(touched.map(g => [g.projectId, g._max.updatedAt]))
  const ranAt = new Map(ran.map(g => [g.primaryOwnerId, g._max.updatedAt]))
  return projects.map(p => ({
    id: p.id,
    key: p.key,
    name: p.name,
    space: p.space,
    admins: adminRows.filter(r => r.projectId === p.id).map(r => people.get(r.userId)!),
    memberCount: countOf.get(p.id) ?? 0,
    lastActivityAt: latest([p.updatedAt, touchedAt.get(p.id), ranAt.get(p.id)]),
    closedAt: p.closedAt,
  }))
}

function latest(dates: Array<Date | null | undefined>): Date {
  return new Date(Math.max(...dates.filter((d): d is Date => d instanceof Date).map(d => d.getTime())))
}

/** Every project the org admin is not in. */
export const getOrgAdminProjectFacts: GetOrgAdminProjectFacts<void, OrgAdminProjectFact[]> = async (_args, context: Ctx) => {
  await requireRole(context, 'ADMIN', 'Listing the projects you are not in', ORG_ADMIN_FACTS_REFUSAL)
  return orgAdminProjectFacts(context.user!.id)
}

/** One project the org admin is not in, by key; a personal one, or one they are in, answers as a missing one. */
export const getProjectFacts: GetProjectFacts<{ key: string }, OrgAdminProjectFact> = async (args, context: Ctx) => {
  await requireRole(context, 'ADMIN', 'Reading a project you are not in', ORG_ADMIN_FACTS_REFUSAL)
  if (typeof args?.key !== 'string' || !args.key) throw new HttpError(400, 'A project is named by its key')
  const [fact] = await orgAdminProjectFacts(context.user!.id, { key: args.key })
  if (!fact) throw new HttpError(404, 'Project not found')
  return fact
}
