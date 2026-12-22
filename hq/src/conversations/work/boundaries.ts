/**
 * The boundaries a person and an agent share, and the three checks that admit work to one (conversation layer
 * spec, Commissioning outside the place). A conversation may commission work in any of them, not only its own
 * place; each operation is admitted on its own, for its own boundary, as things stand at that moment: the person
 * is a member there, the agent is assigned there, and the tool is allowed there.
 *
 * A conversation keeps no list of places (adr-0207): work is admitted in any place the asker and the agent share, by
 * the same three checks, for that asker alone; a task's conversation still reaches its task's project only. A refusal is the lead's words to say, about the
 * person it talks to ("you're not a member of Finance").
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { CapabilityEffectivePermissions } from '@agenthix/core'
import { organisationPermissions, overrideFromRow, runPermissions, type OverrideBoundary } from '../../agents/overrides/agentOverrideService'
import { resolveEffectivePermissions, type EffectivePermissions } from '../../agents/permissions/effectivePermissions'
import { isProjectVisibleTo, projectStanding, visibleProjectsFilter, worksInProjectsFilter } from '../../projects/membership'
import { turnToolState } from '../../server/controlplane/turnCaller'
import type { AdmitToBoundary, SharedBoundary } from '../contract'
import { holdsPlace, placesOf, samePlace } from '../places'
import { placesAreAskedIn } from '../placesUsed'
import { NO_LONGER_IN_IT, stillInConversation } from '../members/standing'

/** What the lead passes as `boundary` for the person's own space. */
export const PERSONAL_BOUNDARY_KEY = 'personal'
export const PERSONAL_BOUNDARY_NAME = 'your space'

export function personalBoundary(personId: string): SharedBoundary {
  return { key: PERSONAL_BOUNDARY_KEY, type: 'user', id: personId, name: PERSONAL_BOUNDARY_NAME }
}

const asProject = (p: { id: string; key: string; name: string }): SharedBoundary => ({ key: p.key, type: 'project', id: p.id, name: p.name })

/**
 * The person's own space, then every project they work in that the agent is assigned to, by name. Whether the
 * agent may start work in each is the admission's question.
 */
export async function sharedBoundaries(personId: string, agentId: string): Promise<SharedBoundary[]> {
  const projects = await prisma.project.findMany({
    where: { ...worksInProjectsFilter(personId), agents: { some: { agentId } } },
    select: { id: true, key: true, name: true },
    orderBy: { name: 'asc' },
  })
  return [personalBoundary(personId), ...projects.map(asProject)]
}

/**
 * The projects the person works in that the agent is not assigned to: places that exist and that the person can
 * reach, where no work of this agent's can start until a project admin assigns it — never "no such project".
 */
export async function unassignedProjects(personId: string, agentId: string): Promise<SharedBoundary[]> {
  const projects = await prisma.project.findMany({
    where: { ...worksInProjectsFilter(personId), agents: { none: { agentId } } },
    select: { id: true, key: true, name: true },
    orderBy: { name: 'asc' },
  })
  return projects.map(asProject)
}

/** How a person or the lead may name a project, reduced to its name: "the Walkthrough project" → "Walkthrough". */
export function projectWords(words: string): string {
  return words.trim().replace(/^["'“‘]|["'”’]$/g, '').replace(/^the\s+/i, '').replace(/\s+project$/i, '').trim()
}

/**
 * The places the words name for this person: their own space; else the project with that key (matched without
 * case); else the projects with that name — narrowed, when several share it, to those the person works in. Found
 * whether or not the person and the agent share it, so admission can say why it is refused, but only among the
 * projects the person can see: one they cannot is found by no key and no name, as if it did not exist (spaces spec
 * S13). Empty when nothing matches; more than one when the name is ambiguous.
 */
export async function placesNamed(personId: string, words: string): Promise<SharedBoundary[]> {
  const wanted = words.trim()
  if (wanted.toLowerCase() === PERSONAL_BOUNDARY_KEY) return [personalBoundary(personId)]
  const select = { id: true, key: true, name: true } as const
  const seen = (where: Prisma.ProjectWhereInput): Prisma.ProjectWhereInput => ({ AND: [where, { personalOwnerId: null }, visibleProjectsFilter(personId)] })
  const byKey = await prisma.project.findFirst({ where: seen({ key: { equals: wanted, mode: 'insensitive' } }), select })
  if (byKey) return [asProject(byKey)]
  const name = projectWords(wanted)
  if (!name) return []
  const named = await prisma.project.findMany({ where: seen({ name: { equals: name, mode: 'insensitive' } }), select, orderBy: { key: 'asc' } })
  if (named.length < 2) return named.map(asProject)
  const theirs = await prisma.project.findMany({ where: { id: { in: named.map(p => p.id) }, ...worksInProjectsFilter(personId) }, select, orderBy: { key: 'asc' } })
  return (theirs.length > 0 ? theirs : named).map(asProject)
}

/** A place as the lead reads it in a list: its key, then what it is. */
export function placeLine(b: SharedBoundary): string {
  return `${b.key} (${b.type === 'user' ? 'your space' : b.name})`
}

function asCapabilityPermissions(effective: EffectivePermissions): CapabilityEffectivePermissions {
  const bypassed = effective.approval === 'bypassed'
  return {
    bypassed,
    allowedTools: bypassed ? [] : effective.allowedTools,
    allowedBashPatterns: effective.allowedBashPatterns,
    neverTools: effective.allowedTools.filter(p => p.state === 'never').map(p => p.name),
  }
}

async function leftRefusal(personId: string): Promise<string | null> {
  const person = await prisma.user.findUnique({ where: { id: personId }, select: { deactivatedAt: true } })
  return !person || person.deactivatedAt !== null ? "you're no longer in the organisation" : null
}

async function memberRefusal(personId: string, boundary: SharedBoundary): Promise<string | null> {
  const left = await leftRefusal(personId)
  if (left) return left
  if (boundary.type === 'user') return boundary.id === personId ? null : "that space is someone else's"
  const standing = await projectStanding(boundary.id, personId)
  // A project the person cannot see is not named to them (spaces spec S13).
  if (standing === 'none') return (await isProjectVisibleTo(boundary.id, personId)) ? `you're not a member of ${boundary.name}` : "you're not a member of that project"
  if (standing === 'reads') return `you can only read ${boundary.name}, not start work there`
  return null
}

/** What the lead says when the agent is not on a project: why, and how a project admin puts it there. */
export function notAssigned(agentName: string, projectName: string): string {
  return `${agentName} isn't assigned to ${projectName}; a project admin can assign ${agentName} there: in ${projectName}, ` +
    `open Members, select ＋ Add, then An agent, and Assign beside ${agentName}`
}

const agentToAdmit = (agentId: string) => prisma.agent.findUnique({
  where: { id: agentId },
  select: { id: true, name: true, approval: true, allowedTools: true, allowedBashPatterns: true },
})

async function agentRefusal(agentId: string, boundary: SharedBoundary, tool: string): Promise<string | null> {
  const agent = await agentToAdmit(agentId)
  if (!agent) return 'this agent no longer exists'
  if (boundary.type === 'project') {
    const assigned = await prisma.projectAgent.findUnique({
      where: { projectId_agentId: { projectId: boundary.id, agentId } },
      select: { agentId: true },
    })
    if (!assigned) return notAssigned(agent.name, boundary.name)
  }
  // The agent's own permissions with the boundary's override on top, the strictest winning: what a run there gets.
  return toolRefusal(agent.name, await runPermissions(agent, boundary as OverrideBoundary), boundary, tool)
}

function toolRefusal(agentName: string, effective: EffectivePermissions, boundary: SharedBoundary, tool: string): string | null {
  // Read by the tool's own name: run_task, the start-work group's other tool, is always injected and can never be
  // turned off, so start_work is off only where a list sets start_work itself to Never.
  if (turnToolState(asCapabilityPermissions(effective), tool) === 'never') {
    return tool === 'start_work'
      ? `${agentName} isn't allowed to start work in ${boundary.name}`
      : `${agentName} isn't allowed to use ${tool} in ${boundary.name}`
  }
  return null
}

/**
 * What the lead says of a place the person can reach that a task's conversation does not hold: places are not added
 * to any conversation (adr-0207), so the words name no way to add one.
 */
export function notInConversation(name: string): string {
  return `${name} isn't in this conversation, so no work can start there`
}

const boundaryName = (b: SharedBoundary) => (b.type === 'user' ? PERSONAL_BOUNDARY_NAME : b.name)

export const admitToBoundary: AdmitToBoundary = async ({ personId, agentId, boundary, tool, conversationId }) => {
  const member = await memberRefusal(personId, boundary)
  if (member) return { ok: false, reason: member }
  if (conversationId && !(await stillInConversation(conversationId, personId))) return { ok: false, reason: NO_LONGER_IN_IT }
  if (conversationId && !(await placesAreAskedIn(conversationId)) && !(await holdsPlace(conversationId, { type: boundary.type, id: boundary.id }))) {
    return { ok: false, reason: notInConversation(boundaryName(boundary)) }
  }
  const reason = await agentRefusal(agentId, boundary, tool)
  return reason ? { ok: false, reason } : { ok: true }
}

/** Only the boundaries among the conversation's places, when one is given and it keeps a list of them. */
async function inConversation(boundaries: SharedBoundary[], conversationId?: string): Promise<SharedBoundary[]> {
  if (!conversationId || (await placesAreAskedIn(conversationId))) return boundaries
  const places = await placesOf(conversationId)
  return boundaries.filter(b => places.some(p => samePlace(p, { type: b.type, id: b.id })))
}

/**
 * The shared boundaries the agent may start work in for this person now, among the conversation's places if given: the
 * answer `admitToBoundary` gives for each, in as many queries for a hundred as for one.
 */
export async function admittedBoundaries(personId: string, agentId: string, tool = 'start_work', conversationId?: string): Promise<SharedBoundary[]> {
  const shared = await inConversation(await sharedBoundaries(personId, agentId), conversationId)
  if (shared.length === 0 || (await leftRefusal(personId))) return []
  // The list is itself of the projects the person works in and the agent is assigned to; what is left to ask is the tool.
  const agent = await agentToAdmit(agentId)
  if (!agent) return []
  const rows = await prisma.agentOverride.findMany({
    where: { agentId, OR: (['project', 'user'] as const).map(type => ({ boundaryType: type, boundaryId: { in: shared.filter(b => b.type === type).map(b => b.id) } })) },
  })
  const overrides = new Map(rows.map(r => [`${r.boundaryType}:${r.boundaryId}`, overrideFromRow(r)]))
  return shared.filter(b => !toolRefusal(agent.name, resolveEffectivePermissions(organisationPermissions(agent), overrides.get(`${b.type}:${b.id}`) ?? null), b, tool))
}

/** The projects the agent is not assigned to, among the conversation's places. */
export async function unassignedInConversation(personId: string, agentId: string, conversationId: string): Promise<SharedBoundary[]> {
  return inConversation(await unassignedProjects(personId, agentId), conversationId)
}
