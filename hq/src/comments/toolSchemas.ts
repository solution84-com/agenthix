/**
 * The comment tools' schemas on hq's data path, built from core's declarations as the site's copies are. A run's site
 * forwards them with the calling run's id; hq answers only a run for a conversation.
 */
import { z, type ZodTypeAny } from 'zod'
import { COMMENT_TOOL_DECLARATIONS, type CommentToolDeclaration } from '@agenthix/core'
import type { ControlPlaneTool } from '../server/controlplane/toolSchemas'

const RUN_ID = z.string().optional().describe('Filled in by the site with the run this is called from; leave it out')

/** One argument's schema: a part is an object hq reads itself (readPartTarget), so only its shape is checked here. */
export function commentArgSchema(arg: CommentToolDeclaration['args'][string]): ZodTypeAny {
  let schema: ZodTypeAny = arg.type === 'part'
    ? z.object({ kind: z.string() }).passthrough()
    : arg.enum ? z.enum(arg.enum as [string, ...string[]]) : arg.maxLength === undefined ? z.string() : z.string().max(arg.maxLength)
  if (arg.optional) schema = schema.optional()
  return schema.describe(arg.description)
}

function toolSchema(d: CommentToolDeclaration): ControlPlaneTool {
  const schema: Record<string, ZodTypeAny> = { runId: RUN_ID }
  for (const [name, arg] of Object.entries(d.args)) schema[name] = commentArgSchema(arg)
  return { name: d.name, area: d.area, description: d.description, schema }
}

export const COMMENT_TOOL_SCHEMAS: ControlPlaneTool[] = COMMENT_TOOL_DECLARATIONS.map(toolSchema)
