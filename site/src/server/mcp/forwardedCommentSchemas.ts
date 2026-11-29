/**
 * The agent's comment tools (core's `COMMENT_TOOL_DECLARATIONS`; the unit's comments spec, *the agent's side*), built
 * from the same declarations as hq's copies and forwarded to hq with the calling run's id.
 */
import { z, type ZodRawShape, type ZodTypeAny } from 'zod'
import { COMMENT_TOOL_DECLARATIONS, type CommentToolDeclaration, type ToolPermission } from '@agenthix/core'
import type { ForwardedTool } from './forwardedToolSchemas'

function argSchema(arg: CommentToolDeclaration['args'][string]): ZodTypeAny {
  let schema: ZodTypeAny = arg.type === 'part'
    ? z.object({ kind: z.string() }).passthrough()
    : arg.enum ? z.enum(arg.enum as [string, ...string[]]) : arg.maxLength ? z.string().max(arg.maxLength) : z.string()
  if (arg.optional) schema = schema.optional()
  return schema.describe(arg.description)
}

export const FORWARDED_COMMENT_TOOLS: ForwardedTool[] = COMMENT_TOOL_DECLARATIONS.map(d => {
  const schema: ZodRawShape = {
    ...Object.fromEntries(Object.entries(d.args).map(([k, a]) => [k, argSchema(a)])),
    runId: z.string().optional().describe('Filled in by the site with the run this is called from; leave it out'),
  }
  return { name: d.name, area: d.area, description: d.description, schema, runIdFromCaller: true as const }
})

export const COMMENT_TOOL_NAMES_FORWARDED: ReadonlySet<string> = new Set(FORWARDED_COMMENT_TOOLS.map(t => t.name))

/**
 * The comment tools never ask: each reaches only the comments sent to the run's own conversation, and its one change
 * is a reply there, all checked by hq on every call. One an agent's settings put at Never stays there.
 */
export function withCommentTools(permissions: ToolPermission[]): ToolPermission[] {
  const never = new Set(permissions.filter(p => COMMENT_TOOL_NAMES_FORWARDED.has(p.name) && p.state === 'never').map(p => p.name))
  return [
    ...permissions.filter(p => !COMMENT_TOOL_NAMES_FORWARDED.has(p.name) || never.has(p.name)),
    ...[...COMMENT_TOOL_NAMES_FORWARDED].filter(name => !never.has(name)).map(name => ({ name, state: 'always' as const })),
  ]
}
