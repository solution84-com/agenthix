/**
 * A turn's tools, cut to the part it answers in (the unit's collaboration spec, section 6; safeguards, sections 1
 * and 3; security rules 4, 15 and 18). Each is decided by hq and none by the agent:
 *
 * - **A main-conversation turn hands off, never reads.** A call is held where it runs to the places every reader of
 *   the part can access (tools/partReach.ts), so it is refused before it reads or changes anything elsewhere; only
 *   the tools that hand work to a place for the asker are not. What a call read is also known when it ends (its
 *   `sourcePlaces`, found by hq): if some reader of the part cannot access one of those places, the turn is not given
 *   the result, and is told why. So nothing a reply streams or writes was drawn from a place a reader of its part
 *   cannot access.
 * - **That rests on every tool saying how its reads are named** (tools/toolReads.ts). A tool nobody placed there is
 *   not offered and not run wherever a turn is cut to a part: what it would read is unknown, and an unknown source is
 *   one nobody else can access, never no place.
 * - **No approval tool, and nothing that is one person's alone, where others read.** `answer_approval`, the memory
 *   tools and `suggest_place` are not offered to a turn in a part more than one person reads, and a call that names
 *   one anyway (through `use_tool`) is refused before it runs.
 */
import type { LeadToolDefinition, ToolAdapter, ToolCallOutcome } from '../contract'
import { othersReadPart, type PartFilter } from '../members/parts'
import { unwrapUseTool } from '../tools/foldedTools'
import { ANSWER_APPROVAL } from '../tools/toolNames'
import { backgroundOnlyRefusal, foundFromTurn, STARTERS } from '../tools/backgroundWorkTools'
import { readsOf, runReadsOf } from '../tools/toolReads'
import { reachOfCall } from '../tools/partReach'
import { OUTSIDE_PART, withinPlaces } from '../placesRead'
import { ControlPlaneError } from '../../server/controlplane/types'

/** `remember` is the memory tool's own name (memory/leadMemoryTools.ts). */
export const NOT_WHERE_OTHERS_READ: ReadonlySet<string> = new Set([ANSWER_APPROVAL, 'remember'])

export const OTHERS_READ_HERE = "is not available here, because more than one person reads this part of the conversation. The person answers a request on its card themselves, and nothing that is one person's alone (what is remembered about them, their own places) is read or kept where others read."

export const NOT_PLACED = 'is not available here: what it reads has not been declared, so it is not run in a conversation whose parts are read by different people.'

export const WITHHELD_FROM_PART = "This came from a place that not everyone reading this part of the conversation can access, so it cannot be read here and you were given none of it. Do not guess at it. If the person you are answering wants work done there, start that work for them: its result goes to the people who can access the place."

/** Why a turn in this part is not offered this tool and may not call it, or null when it may. Decided before the call runs. */
export function notInPart(tool: string, part: PartFilter): string | null {
  if (part.all) return null
  const reads = readsOf(tool)
  if (reads === null) return `${tool} ${NOT_PLACED}`
  if (othersReadPart(part) && (reads === 'asker' || NOT_WHERE_OTHERS_READ.has(tool))) return `${tool} ${OTHERS_READ_HERE}`
  return null
}

/**
 * Whether a turn in this part may be told of a tool that only its background work has. Naming one reads nothing, and the
 * work that has it is held to its own place. One nobody placed, or that reads what is one person's alone where others
 * read, stays unnamed.
 */
export function namedInPart(tool: string, part: PartFilter): boolean {
  if (part.all) return true
  const reads = runReadsOf(tool)
  return reads !== null && !(othersReadPart(part) && (reads === 'asker' || NOT_WHERE_OTHERS_READ.has(tool)))
}

/** The tools a turn in this part is shown. */
export function offeredInPart<T extends Pick<LeadToolDefinition, 'name'>>(tools: readonly T[], part: PartFilter): T[] {
  return tools.filter(t => notInPart(t.name, part) === null)
}

/** A call's outcome as the turn may be given it: a result read from a place some reader cannot access is withheld. */
export async function outcomeForPart(outcome: ToolCallOutcome, part: PartFilter): Promise<ToolCallOutcome> {
  if (part.all || outcome.status !== 'done') return outcome
  const places = outcome.sourcePlaces ?? []
  if (places.length === 0 || (await part.seesPlaces(places))) return outcome
  return { status: 'refused', reason: WITHHELD_FROM_PART }
}

/** The tool adapter for a turn in this part: every call goes through the rules above before the turn sees anything of it. */
export function toolsForPart(tools: ToolAdapter, part: PartFilter): ToolAdapter {
  if (part.all) return tools
  const notOffered = (name: string) => notInPart(name, part) !== null
  const notNamed = (name: string) => !namedInPart(name, part)
  return {
    ...tools,
    toolsFor: async capability => offeredInPart(await tools.toolsFor(capability), part),
    ...(tools.foldedFor && { foldedFor: async capability => offeredInPart(await tools.foldedFor!(capability), part) }),
    ...(tools.readsOnly && { readsOnly: (capability, call) => tools.readsOnly!(capability, call) }),
    async call(capability, asked, options) {
      const name = unwrapUseTool(asked).name
      const refusal = notInPart(name, part)
      if (refusal) return { status: 'refused', reason: readsOf(name) === null && foundFromTurn(name) && namedInPart(name, part) ? backgroundOnlyRefusal(name, STARTERS) : refusal }
      const reach = await reachOfCall(name, part)
      // The tool search answers from the turn's offer: it is told what this part is not offered.
      let outcome: ToolCallOutcome
      try {
        outcome = await withinPlaces(reach, () => tools.call(capability, asked, { ...options, notOffered, notNamed }))
      } catch (err) {
        // A conversation tool that does not turn the control plane's refusal into its own words is refused here.
        if (err instanceof ControlPlaneError && err.message.endsWith(OUTSIDE_PART)) return { status: 'refused', reason: err.message }
        throw err
      }
      return outcomeForPart(outcome, part)
    },
  }
}
