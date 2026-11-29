/**
 * An answering run (the unit's agent conversations spec, *Answers are read-only, enforced below the agent*): the run of
 * a worker that answers another agent's question in an agent conversation. It changes nothing and reaches nothing
 * outside the platform, whatever its agent's own permissions say.
 *
 * hq signs `answering` into the run's capability, derived from the session row at every mint and renewal, so the
 * mark cannot lapse while the run goes on. The site enforces it from the verified claim, never from the dispatch:
 * the place's `container/` bound read-only, a container of its own on a network with no way out and no resolver of
 * names outside it, no person's harness home, and the gate refusing every tool not named below. hq refuses every
 * operation not named below on the data path too, so neither side depends on the other.
 *
 * Added in site protocol 1.4. hq starts an answering run only on a site that has stated 1.4 or later
 * (`siteUnderstandsAnsweringRuns`): an older site would ignore the claim and run the worker with its agent's write
 * tools and the network.
 */
import { parseProtocolVersion } from './connection.js'

/** The session type of an answering worker's session (core's `SESSION_TYPES`). */
export const ANSWERING_SESSION_TYPE = 'answer' as const

/** The site protocol version that first understands an answering run. */
export const ANSWERING_RUN_SINCE = '1.4'

/** The capability claim: the agent conversation the run answers in, and the one place it works in. */
export interface CapabilityAnswering {
  conversationId: string
  /** The place the answering worker runs as: always a project, never a person's own space (spec, *runs as the place*). */
  projectId: string
}

/** Reads the answering claim off a verified token's payload, or null when it is absent or malformed. */
export function parseCapabilityAnswering(value: unknown): CapabilityAnswering | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  const nonEmpty = (s: unknown): s is string => typeof s === 'string' && s.length > 0
  if (!nonEmpty(v.conversationId) || !nonEmpty(v.projectId)) return null
  return { conversationId: v.conversationId, projectId: v.projectId }
}

/**
 * Whether a payload carries an answering claim at all, well formed or not. A payload that names one the site cannot
 * read is refused, never run as an ordinary run.
 */
export function claimsAnswering(payload: Record<string, unknown>): boolean {
  return payload.answering !== undefined && payload.answering !== null
}

/**
 * The runtime tools an answering run may call, by their canonical names: reading files, and the shell, which the
 * agent's own permissions still decide and whose writes the read-only mount refuses.
 */
export const ANSWERING_RUNTIME_TOOLS: readonly string[] = ['read_file', 'glob_files', 'grep_files', 'bash']

/**
 * The platform tools an answering run may call: each reads only, inside the run's one project, and returns nothing
 * of a person's own (no memory, no conversation of a person). Everything else is refused, a tool added later
 * included, until it is named here.
 */
export const ANSWERING_PLATFORM_TOOLS: readonly string[] = [
  'get_task_details',
  'list_tasks',
  'list_boards',
  'get_board',
  'list_milestones',
  'search_knowledge',
  'read_knowledge',
  'find_tools',
]

/** Tools the site serves itself that an answering run may call: stopping the commands it started. */
export const ANSWERING_SITE_TOOLS: readonly string[] = ['stop_processes']

const ALLOWED = new Set<string>([...ANSWERING_RUNTIME_TOOLS, ...ANSWERING_PLATFORM_TOOLS, ...ANSWERING_SITE_TOOLS])

/** What an answering run is told of a tool it may not call. */
export const ANSWERING_REFUSAL_TEXT = (name: string) =>
  `${name} is not available here: you are answering another agent's question, and an answer only reads. Nothing ` +
  'was changed. Answer from what you can read; work that needs a change becomes a task assigned to you, which people see.'

/** Whether an answering run may call this tool, by its canonical name (or the harness's own, for a tool with none). */
export function answeringMayCall(toolName: string): boolean {
  return ALLOWED.has(toolName)
}

/** Whether a site that stated `version` understands an answering run. A version that cannot be read does not. */
export function siteUnderstandsAnsweringRuns(version: string | null | undefined): boolean {
  if (!version) return false
  const stated = parseProtocolVersion(version)
  const since = parseProtocolVersion(ANSWERING_RUN_SINCE)!
  if (!stated) return false
  return stated.major > since.major || (stated.major === since.major && stated.minor >= since.minor)
}
