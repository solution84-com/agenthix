/**
 * The artefact tools' schemas on hq's data path, built from core's declarations as the site's copies are. A run's site
 * forwards them with the calling run's id; hq answers only a run for a conversation.
 */
import { z, type ZodTypeAny } from 'zod'
import { ARTEFACT_TOOL_DECLARATIONS, type ArtefactToolDeclaration } from '@agenthix/core'
import type { ControlPlaneTool } from '../server/controlplane/toolSchemas'

const RUN_ID = z.string().optional().describe('Filled in by the site with the run this is called from; leave it out')

function toolSchema(d: ArtefactToolDeclaration): ControlPlaneTool {
  const schema: Record<string, ZodTypeAny> = { runId: RUN_ID }
  for (const [name, arg] of Object.entries(d.args)) {
    schema[name] = (arg.maxLength === undefined ? z.string() : z.string().max(arg.maxLength)).describe(arg.description)
  }
  return { name: d.name, area: d.area, description: d.description, schema }
}

export const ARTEFACT_TOOL_SCHEMAS: ControlPlaneTool[] = ARTEFACT_TOOL_DECLARATIONS.map(toolSchema)
