/**
 * hq's half of an answering run (core's answeringRun.ts; the unit's agent conversations spec, security rule 1): what
 * its capability says, and what the data path refuses it. Both are decided from the session row, never from a
 * dispatch or a site: the claim is derived at every mint and renewal (capabilityService.ts), so it cannot lapse
 * while the run goes on, and the refusal reads the claim hq signed.
 */
import {
  ANSWERING_PLATFORM_TOOLS, ANSWERING_SESSION_TYPE, ANSWERING_SITE_TOOLS, answeringMayCall, parseCapabilityAnswering,
  type CapabilityAnswering, type CapabilityClaims, type CapabilityEffectivePermissions, type ToolPermission,
} from '@agenthix/core'
import { ControlPlaneError } from '../../server/controlplane/types'

type AnsweringSession = {
  id: string
  sessionType: string
  primaryOwnerType: string | null
  primaryOwnerId: string | null
  primaryWorkspaceId: string | null
  taskId?: string | null
  conversationId?: string | null
}

/** The tools an answering run is refused whatever its agent's permissions, which the harness then never offers. */
const ALWAYS_NEVER = ['write_file', 'edit_file', 'web_fetch', 'web_search']

/**
 * The answering claim for a session, or null for any other session. A session marked as answering that does not
 * fit (no conversation, not a project's own files, a task's) is refused: it is never signed as an ordinary run.
 */
export function answeringClaimOf(session: AnsweringSession): CapabilityAnswering | null {
  if (session.sessionType !== ANSWERING_SESSION_TYPE) return null
  if (!session.conversationId || session.primaryOwnerType !== 'project' || !session.primaryOwnerId || session.primaryWorkspaceId || session.taskId) {
    throw new Error(`Session ${session.id} is an answering worker that does not fit one: it is not signed`)
  }
  return { conversationId: session.conversationId, projectId: session.primaryOwnerId }
}

/**
 * An answering run's permissions: nothing bypassed, only reading tools at Always, the shell only where the agent
 * already had it at Always (an Ask has nobody to approve it), and every write and web tool Never.
 */
export function answeringPermissions(p: CapabilityEffectivePermissions): CapabilityEffectivePermissions {
  const kept = (t: ToolPermission): ToolPermission | null => {
    if (!answeringMayCall(t.name) || ALWAYS_NEVER.includes(t.name)) return null
    return t.state === 'always' ? t : { ...t, state: 'never' }
  }
  const listed = p.bypassed
    // A bypassed agent saved no list: it is given the reading tools, and no shell.
    ? ['read_file', 'glob_files', 'grep_files'].map(name => ({ name, state: 'always' as const }))
    : p.allowedTools.map(kept).filter((t): t is ToolPermission => t !== null)
  // The platform's reads at Always, unless the agent's own list says Never: absent, the gate would read them as Ask,
  // which nobody can approve here.
  const allowedTools = [
    ...listed,
    ...[...ANSWERING_PLATFORM_TOOLS, ...ANSWERING_SITE_TOOLS].filter(name => !listed.some(t => t.name === name)).map(name => ({ name, state: 'always' as const })),
  ]
  const shell = allowedTools.some(t => t.name === 'bash' && t.state === 'always')
  return {
    bypassed: false,
    allowedTools,
    allowedBashPatterns: shell ? p.allowedBashPatterns.map(b => (b.state === 'ask' ? { ...b, state: 'never' as const } : b)) : [],
    neverTools: [...new Set([...p.neverTools, ...ALWAYS_NEVER, ...(shell ? [] : ['bash'])])],
  }
}

/** The claims an answering session's capability gains, to spread into the claims; none for any other session. */
export function answeringClaims(session: AnsweringSession, permissions: CapabilityEffectivePermissions): { answering?: CapabilityAnswering; permissions: CapabilityEffectivePermissions } {
  const answering = answeringClaimOf(session)
  return answering ? { answering, permissions: answeringPermissions(permissions) } : { permissions }
}

/** Whether a run's capability is an answering run's, well formed or not. */
export function isAnsweringRun(claims: Pick<CapabilityClaims, 'answering'>): boolean {
  return claims.answering !== undefined && claims.answering !== null
}

/**
 * Refuses on the data path every operation an answering run may not call: only the reads core names pass, so an
 * operation added later is refused until it is named there. A malformed claim refuses everything.
 */
export function refuseAnsweringCall(claims: Pick<CapabilityClaims, 'answering'>, operation: string): void {
  if (!isAnsweringRun(claims)) return
  if (!parseCapabilityAnswering(claims.answering) || !answeringMayCall(operation)) {
    throw new ControlPlaneError('forbidden', `${operation} is not available to a run answering another agent: an answer only reads`)
  }
}
