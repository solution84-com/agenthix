/**
 * The site's half of an answering run (core's answeringRun.ts; the unit's agent conversations spec, security rules 1
 * and 5). Everything here is decided from the verified capability, never from the dispatch payload:
 *
 * - `requireAnsweringFit`: a run whose capability claims to answer runs only as its project, only in a container,
 *   and only with a claim the site can read; anything else fails before any side effect.
 * - `answeringGateRefusal`: the gate refuses every tool core does not name for an answering run, before the agent's
 *   own permissions are looked at, so a bypassed agent is held too.
 * - `answeringWithheldTools`: the platform tools the MCP server does not even list for it.
 *
 * Its container is keyed apart (`offline` on the key), bound read-only and started on an internal network with no
 * resolver outside it (containerNetwork.ts, containerRunArgs.ts).
 */
import {
  ANSWERING_REFUSAL_TEXT, ANSWERING_SESSION_TYPE, answeringMayCall, claimsAnswering, parseCapabilityAnswering,
  type CapabilityAnswering, type CapabilityRunner,
} from '@agenthix/core'

export class AnsweringRunError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AnsweringRunError'
  }
}

/**
 * The run's answering claim, or null for an ordinary run. Throws when the claim is there but cannot be honoured:
 * malformed, not run as its project, or with no container to hold it (development without isolation).
 */
export function requireAnsweringFit(
  verified: Record<string, unknown>,
  runner: CapabilityRunner,
  /** The run's session's type, from the site's own row; null when it could not be read (the launch then fails). */
  sessionType: string | null,
  isolation: boolean = process.env.AGENT_CONTAINER_ISOLATION === 'true',
): CapabilityAnswering | null {
  // The claim and the session type go together: an answering session never runs as an ordinary run, nor the claim
  // on an ordinary session.
  if (!claimsAnswering(verified)) {
    if (sessionType === ANSWERING_SESSION_TYPE) throw new AnsweringRunError('An answering session runs only with the answering claim')
    return null
  }
  if (sessionType !== null && sessionType !== ANSWERING_SESSION_TYPE) throw new AnsweringRunError('The answering claim names a session that is not an answering one')
  const answering = parseCapabilityAnswering(verified.answering)
  if (!answering) throw new AnsweringRunError('The run capability names an answering run this site cannot read')
  if (runner.kind !== 'project' || runner.projectId !== answering.projectId) {
    throw new AnsweringRunError('An answering run runs only as its project')
  }
  if (!isolation) throw new AnsweringRunError('An answering run needs container isolation, which this site has off')
  return answering
}

/**
 * An answering run never holds a person's sign-in: a subscription login would be written into the project's harness
 * home, beside every run of the project. hq never sends one (it resolves the run's model with no person); this holds
 * if it ever did.
 */
export function requireNoPersonalLogin(answering: CapabilityAnswering | null, credential: { kind: string } | null): void {
  if (answering && credential?.kind === 'subscription') throw new AnsweringRunError("An answering run runs on the organisation's models, never on a person's sign-in")
}

/** Why an answering run may not make this call, or null when it may (or the run is no answering run). */
export function answeringGateRefusal(context: { answering?: CapabilityAnswering }, toolName: string): string | null {
  if (!context.answering) return null
  return answeringMayCall(toolName) ? null : ANSWERING_REFUSAL_TEXT(toolName)
}

/** The MCP server's withheld set for an answering run: every tool core does not name, on top of the run's own. */
export class AnsweringWithheld extends Set<string> {
  override has(name: string): boolean {
    return !answeringMayCall(name) || super.has(name)
  }
}
