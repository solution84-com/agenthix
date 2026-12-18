import { roleAtLeast, minRoleForOrgEscapingTool, type OrgEscapingTool } from '../identity/rolePolicy'
import { projectStanding } from '../../projects/membership'
import { seesTasks, taskStanding, type TasksReader } from '../../projects/taskAccess'
import { CLOSED_REFUSAL, isProjectClosed } from '../../projects/closedProject'
import { ControlPlaneError, type CallerContext, type ConnectionGrant } from './types'
import { actingPerson, confinedProjectId, reachesOwnSpace } from './runPerson'
import { noteProjectRead, noteTasksRead } from '../../conversations/placesRead'
import { aloneInConversation } from '../../conversations/members/standing'

/**
 * A run may do in hq only what both its boundary and the person it is for may
 * do (adr-0101): the boundary confines it (adr-0060), and each operation checks
 * that person as its browser twin checks the signed-in person — their current
 * organisation role for what is organisation-wide, and their role in the
 * project for the rest: a Viewer sees its tasks, a Planner changes them, and neither has its work (adr-0231). A
 * connection is its person, further limited to its own project list (adr-0090).
 * A conversation's turn is the person whose message it answers, confined to the
 * conversation's place as a run is to its boundary (adr-0082).
 * An agent's permissions never enter into it: Bypassed widens nothing here.
 *
 * **The browser operation and its control-plane twin move together.** A check
 * added to one side and missing from the other is a privilege escalation.
 */

/** Org-escaping tools (spec §H2): the person's role must clear the floor. They
 *  act on the whole organisation, so only a caller that is not confined to
 *  chosen projects may use them: a person's chat in their own storage, or a
 *  connection with no project list. A run in a project stays in its project. */
export async function requireRoleFloor(ctx: CallerContext, tool: OrgEscapingTool): Promise<void> {
  if (ctx.kind === 'connection' && ctx.connection.projectIds !== null) {
    throw new ControlPlaneError('forbidden', `${tool} acts on the whole organisation, beyond the projects this connection is limited to`)
  }
  if (ctx.kind !== 'connection' && !reachesOwnSpace(ctx)) {
    throw new ControlPlaneError('forbidden', `${tool} acts on the whole organisation, beyond the project this ${ctx.kind} is confined to`)
  }
  const { role } = await actingPerson(ctx, tool)
  const floor = minRoleForOrgEscapingTool(tool)
  if (!roleAtLeast(role, floor)) {
    throw new ControlPlaneError('forbidden', `${tool} requires the ${floor} role; caller role is ${role ?? 'none'}`)
  }
}

/** A connection limited to chosen projects reaches those and no other (adr-0090). */
export function requireWithinConnectionProjects(grant: ConnectionGrant, entityProjectId: string | null, what: string): void {
  if (grant.projectIds === null) return
  if (entityProjectId === null || !grant.projectIds.includes(entityProjectId)) {
    throw new ControlPlaneError('forbidden', `${what} is in a project this connection is not limited to`)
  }
}

/** The boundary's confinement alone (adr-0060): a run in a project reaches that
 *  project and no other, and a connection its own project list. A chat in its
 *  person's own storage is confined by its person's membership instead, which
 *  `requireProjectEntitlement` checks. Never enough on its own: every
 *  operation also checks the person, through `requireProjectEntitlement`. */
export function requireProjectScope(ctx: CallerContext, entityProjectId: string | null, what: string): void {
  if (ctx.kind === 'connection') {
    requireWithinConnectionProjects(ctx.connection, entityProjectId, what)
    return
  }
  if (!reachesOwnSpace(ctx) && (entityProjectId === null || entityProjectId !== confinedProjectId(ctx))) {
    throw new ControlPlaneError('forbidden', `${what} is outside this ${ctx.kind}'s project scope`)
  }
}

/**
 * Something named by its id, in a project whose tasks the person can't see, answers as one that does not exist, in the
 * same words (access.md A3). What they do see and may not use is refused after, as that.
 */
export async function requireSeen(ctx: CallerContext, projectId: string, what: string, missing: string): Promise<void> {
  const { userId } = await actingPerson(ctx, what)
  if (!(await seesTasks(projectId, userId))) throw new ControlPlaneError('not_found', missing)
}

/**
 * What an operation does in a project (access.md A4): sees its tasks, plans them, reads its work, or does it, which is
 * any other change. An operation that does not say is held to `work`.
 */
export type ProjectUse = 'see tasks' | 'plan' | 'read' | 'work'

/** Said to a turn whose person sees a project's tasks and not its work, where others are in the conversation. */
export const ASK_IN_YOUR_OWN_CHAT =
  "can't be done in a conversation other people are in, since the person this acts for sees this project's tasks and not its work. " +
  'They can ask in a chat of their own. Nothing was changed.'

/**
 * Whether a caller may act on a role that has the project's tasks and not its work. A person's connection, and an
 * agent's run in its person's own space, are that person there; so is a turn in their own space while nobody else is in
 * the conversation, since its reply is theirs alone (adr-0206). A run or a turn in the project holds its work, and is
 * for who does it.
 */
async function actsOnTasksAlone(ctx: CallerContext, userId: string): Promise<'may' | 'others are in it' | 'no'> {
  if (ctx.kind === 'connection') return 'may'
  if (!reachesOwnSpace(ctx)) return 'no'
  if (ctx.kind === 'run') return 'may'
  return (await aloneInConversation(ctx.turn.conversationId, userId)) ? 'may' : 'others are in it'
}

/** The boundary's confinement, then the person: still in the organisation, a
 *  member of the entity's project (ADR-0062), and one whose role there gives
 *  this use of it (adr-0231). The intersection of the two, never a union.
 *  Answers who they are and whether they see its work, which decide the shape of
 *  the answer, and notes for a turn's call which of the two it read: its reply
 *  carries that place (conversations/placesRead.ts). */
export async function requireProjectEntitlement(
  ctx: CallerContext,
  entityProjectId: string | null,
  what: string,
  use: ProjectUse = 'work',
): Promise<TasksReader> {
  requireProjectScope(ctx, entityProjectId, what)
  const changes = use === 'work' || use === 'plan'
  if (changes && ctx.kind === 'turn' && !ctx.turn.actingUserId) {
    throw new ControlPlaneError('forbidden', `${what} changes the project, and this turn acts for no one: it may only read`)
  }
  const person = await actingPerson(ctx, what)
  const standing = entityProjectId === null ? 'none' : await projectStanding(entityProjectId, person.userId)
  const tasks = standing === 'none' && entityProjectId !== null && (use === 'see tasks' || use === 'plan')
    ? await taskStanding(entityProjectId, person.userId) : 'none'
  const acts = tasks === 'none' ? 'no' : await actsOnTasksAlone(ctx, person.userId)
  if (entityProjectId !== null && acts === 'may') noteTasksRead(entityProjectId)
  else if (entityProjectId !== null && acts === 'no') noteProjectRead(entityProjectId)
  if (standing === 'works' || (standing === 'reads' && !changes)) return { userId: person.userId, seesWork: true }
  if (standing === 'reads') throw new ControlPlaneError('forbidden', `${what} changes the project, and the person this acts for may only read it. Nothing was changed.`)
  if (acts === 'others are in it') throw new ControlPlaneError('forbidden', `${what} ${ASK_IN_YOUR_OWN_CHAT}`)
  if (acts === 'may') {
    if (tasks === 'plans' || (tasks === 'views' && use === 'see tasks')) return { userId: person.userId, seesWork: false }
    if (tasks === 'views' && entityProjectId !== null) throw new ControlPlaneError('forbidden', await onlySeesTasks(entityProjectId, what))
  }
  throw new ControlPlaneError('forbidden', `${what} requires membership of this project`)
}

/** Why someone who only sees a project's tasks may not change them: the project is closed, or they have no role that plans. */
async function onlySeesTasks(projectId: string, what: string): Promise<string> {
  if (await isProjectClosed(projectId)) return `${what} is refused. ${CLOSED_REFUSAL} Nothing was changed.`
  return `${what} changes the project's tasks, which needs the Planner, Member or Admin role in it, and the person this acts for has none ` +
    'of them. A Viewer sees its tasks and comments on them; one of its admins can make them a Planner. Nothing was changed.'
}

/** The acting agent is the capability's agent, for every run — chat included — and every turn.
 *  Acting as a different agent is identity falsification (SC-309). A connection
 *  is a person, not an agent: where an operation names an agent as its subject
 *  (whose queue to read), the connection must name it. */
export function actingAgentId(ctx: CallerContext, argAgentId?: string | null): string {
  if (ctx.kind === 'run') return ctx.claims.agentId
  if (ctx.kind === 'turn') return ctx.turn.agentId
  if (!argAgentId) throw new ControlPlaneError('invalid', 'agentId is required')
  return argAgentId
}
