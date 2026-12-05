/**
 * Organisation › Agents' Projects (every screen reviewed spec §3): where an
 * agent is assigned, with each project's narrowing of it, and the projects it
 * could be assigned to. Organisation admins only.
 *
 * A private project stays private to organisation admins (adr-0062): one the
 * admin cannot see is counted, so they see how many projects the agent works
 * in, but never named — no name, no key, no narrowing. One open to them that
 * they have not joined is named, as every list names it, but its narrowing is
 * read inside the project, by its members, so it is not given. Assign offers
 * only the projects the admin is a member of, though `addAgentToProject`
 * itself still lets an organisation admin assign to any project but a
 * person's own.
 *
 * A person's own projects are theirs alone (spaces spec S2, SR4): another
 * person's is never named or counted, and only the reader's own are counted.
 */
import type { GetAgentAssignments } from 'wasp/server/operations'
import type { Prisma } from '@prisma/client'
import { HttpError, prisma } from 'wasp/server'
import { requireRole } from '../server/identity/requireRole'
import { entitledProjectsFilter, visibleProjectsFilter } from '../projects/membership'
import { overrideFromRow, type AgentOverrideValues } from './overrides/agentOverrideService'
import { AGENT_FACTS_SELECT, type AgentFacts } from './agentFacts'

type ProjectRef = { id: string; name: string; key: string; accessLevel: 'OPEN' | 'PRIVATE' | 'SPACE' }

export type AgentAssignmentsView = {
  agent: AgentFacts
  assignments: Array<{
    project: ProjectRef
    assignedAt: Date
    /** Whether the admin is a member of it; one open to them that they have not joined is named without its narrowing. */
    member: boolean
    /** The project's narrowing of the agent ("In this project"), or null when it narrows nothing or the admin is not a member. */
    narrowing: AgentOverrideValues | null
  }>
  /** Projects it is in that the admin cannot see (private, or open only to a space they are not in): counted, never named. */
  privateProjects: number
  /** The reader's own personal projects it is in; another person's are never counted. */
  personalSpaces: number
  /** Projects the admin can see that it is not assigned to yet, for Assign. */
  assignable: ProjectRef[]
}

const PROJECT_REF = { id: true, name: true, key: true, accessLevel: true } as const

export const getAgentAssignments: GetAgentAssignments<{ agentId: string }, AgentAssignmentsView> = async (args, context) => {
  await requireRole(context, 'ADMIN', "Listing an agent's projects")
  const userId = context.user!.id
  const agent = await prisma.agent.findUnique({ where: { id: args.agentId }, select: AGENT_FACTS_SELECT })
  if (!agent) throw new HttpError(404, 'Agent not found')

  const [rows, overrides, assignable] = await Promise.all([
    prisma.projectAgent.findMany({
      where: { agentId: agent.id },
      select: { createdAt: true, project: { select: { ...PROJECT_REF, personalOwnerId: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.agentOverride.findMany({ where: { agentId: agent.id, boundaryType: 'project' } }),
    prisma.project.findMany({
      where: { personalOwnerId: null, agents: { none: { agentId: agent.id } }, ...entitledProjectsFilter(userId) },
      select: PROJECT_REF,
      orderBy: { name: 'asc' },
    }),
  ])
  const shared = rows.filter(r => r.project.personalOwnerId === null)
  const sharedIds = shared.map(r => r.project.id)
  const idsWhere = async (where: Prisma.ProjectWhereInput) => new Set((await prisma.project.findMany({
    where: { id: { in: sharedIds }, ...where },
    select: { id: true },
  })).map(p => p.id))
  const [visible, memberOf] = await Promise.all([idsWhere(visibleProjectsFilter(userId)), idsWhere(entitledProjectsFilter(userId))])
  const seen = shared.filter(r => visible.has(r.project.id))
  const narrowingBy = new Map(overrides.filter(o => memberOf.has(o.boundaryId)).map(o => [o.boundaryId, overrideFromRow(o)]))

  return {
    agent,
    assignments: seen.map(({ createdAt, project: { personalOwnerId: _personal, ...project } }) => ({
      project,
      assignedAt: createdAt,
      member: memberOf.has(project.id),
      narrowing: narrowingBy.get(project.id) ?? null,
    })),
    privateProjects: shared.length - seen.length,
    personalSpaces: rows.filter(r => r.project.personalOwnerId === userId).length,
    assignable,
  }
}
