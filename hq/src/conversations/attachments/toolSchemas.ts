/**
 * `attachment_copy`'s schema on hq's data path, built from core's declaration as the site's copy is. A run's site
 * forwards it with the calling run's id; hq takes the conversation, the place and the person from that run.
 */
import { z, type ZodTypeAny } from 'zod'
import { ATTACHMENT_COPY_DECLARATION } from '@agenthix/core'
import type { ControlPlaneTool } from '../../server/controlplane/toolSchemas'

const RUN_ID = z.string().optional().describe('Filled in by the site with the run this is called from; leave it out')

function toolSchema(d: typeof ATTACHMENT_COPY_DECLARATION): ControlPlaneTool {
  const schema: Record<string, ZodTypeAny> = { runId: RUN_ID }
  for (const [name, arg] of Object.entries(d.args)) {
    schema[name] = (arg.maxLength === undefined ? z.string() : z.string().max(arg.maxLength)).describe(arg.description)
  }
  return { name: d.name, area: d.area, description: d.description, schema }
}

export const ATTACHMENT_TOOL_SCHEMAS: ControlPlaneTool[] = [toolSchema(ATTACHMENT_COPY_DECLARATION)]
