/** The Computer tools' argument schemas for hq's data path, built from core's declarations as the site's are. */
import { z, type ZodRawShape } from 'zod'
import { COMPUTER_IN_USE, COMPUTER_TOOL_DECLARATIONS, type ToolArea } from '@agenthix/core'

type Schema = { name: string; area: ToolArea; description: string; schema: ZodRawShape }
const runId = z.string().optional().describe('Filled in by the site with the run this is called from; leave it out')

const argOf = (a: { description: string; maxLength?: number; optional?: true }) => {
  const its = (a.maxLength ? z.string().max(a.maxLength) : z.string()).describe(a.description)
  return a.optional ? its.optional() : its
}

export const COMPUTER_TOOL_SCHEMAS: Schema[] = COMPUTER_TOOL_DECLARATIONS.map(d => ({
  name: d.name,
  area: d.area,
  description: d.description,
  schema: {
    ...Object.fromEntries(Object.entries(d.args).map(([name, a]) => [name, argOf(a)])),
    runId,
  },
}))

/** The site's own, asked before each thing an agent does on its Computer: no agent is offered it. */
export const COMPUTER_SITE_SCHEMAS: Schema[] = [{ name: COMPUTER_IN_USE, area: 'computers', description: 'Which Computer the calling run has, and its folder and branch there.', schema: { runId } }]
