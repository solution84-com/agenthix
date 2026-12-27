/**
 * The agent's artefact tools (core's `ARTEFACT_TOOL_DECLARATIONS`, artefacts spec section 4), built from the same
 * declarations as hq's copies and forwarded to hq like the code tools, with the calling run's id.
 */
import { z, type ZodRawShape } from 'zod'
import { ARTEFACT_TOOL_DECLARATIONS, ARTEFACT_TOOL_NAMES, ATTACHMENT_COPY_DECLARATION, type ToolPermission } from '@agenthix/core'
import { PLACE_ARTEFACT_CHANGE_TOOLS } from './forwardedPlaceArtefactSchemas'
import type { ForwardedTool } from './forwardedToolSchemas'

export const FORWARDED_ARTEFACT_TOOLS: ForwardedTool[] = ARTEFACT_TOOL_DECLARATIONS.map(d => {
  const schema: ZodRawShape = {
    ...Object.fromEntries(Object.entries(d.args).map(([k, a]) => [k, (a.maxLength ? z.string().max(a.maxLength) : z.string()).describe(a.description)])),
    runId: z.string().optional().describe('Filled in by the site with the run this is called from; leave it out'),
  }
  return { name: d.name, area: d.area, description: d.description, schema, runIdFromCaller: true as const }
})

export const ARTEFACT_TOOL_NAMES_FORWARDED: ReadonlySet<string> = new Set(FORWARDED_ARTEFACT_TOOLS.map(t => t.name))

/**
 * What a run whose role only reads (`runHasWriteTools`, the mode of its container) is not offered, so it is never told
 * of a tool it cannot use: it gets no scratch folder (runScratch.ts), so no working copy to make, open or show, and a
 * copy into its place would be a write (storage spec, security rule 10), and deleting an artefact is a change it has
 * no role to make. `artefact_list` stays. Nor does it publish to its project or write its status update.
 */
export const WITHHELD_FROM_READ_ONLY_RUNS: readonly string[] = [
  ARTEFACT_TOOL_NAMES.new, ARTEFACT_TOOL_NAMES.open, ARTEFACT_TOOL_NAMES.show, ARTEFACT_TOOL_NAMES.copy,
  ARTEFACT_TOOL_NAMES.delete,
  ATTACHMENT_COPY_DECLARATION.name,
  ...PLACE_ARTEFACT_CHANGE_TOOLS,
]

/**
 * The artefact tools never ask: each acts only in the conversation the run answers and its own channel, and a copy
 * only into the run's own place under R3, all checked by hq on every call. One an agent's settings put at Never stays
 * there. A run whose role only reads has each of `WITHHELD_FROM_READ_ONLY_RUNS` at Never, so a harness that kept one from
 * an earlier listing is refused it.
 */
export function withArtefactTools(permissions: ToolPermission[], mode: 'rw' | 'ro'): ToolPermission[] {
  if (mode === 'ro') {
    const withheld = new Set(WITHHELD_FROM_READ_ONLY_RUNS)
    permissions = [
      ...permissions.filter(p => !withheld.has(p.name)),
      ...WITHHELD_FROM_READ_ONLY_RUNS.map(name => ({ name, state: 'never' as const })),
    ]
  }
  const never = new Set(permissions.filter(p => ARTEFACT_TOOL_NAMES_FORWARDED.has(p.name) && p.state === 'never').map(p => p.name))
  return [
    ...permissions.filter(p => !ARTEFACT_TOOL_NAMES_FORWARDED.has(p.name) || never.has(p.name)),
    ...[...ARTEFACT_TOOL_NAMES_FORWARDED].filter(name => !never.has(name)).map(name => ({ name, state: 'always' as const })),
  ]
}
