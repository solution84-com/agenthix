/** The agent's tools for its project's Computers, built from core's declarations and forwarded to hq. */
import { COMPUTER_TOOL_DECLARATIONS } from '@agenthix/core'
import type { ForwardedTool } from './forwardedToolSchemas'
import { forwardedFromDeclaration } from './forwardedWorkflowSchemas'

export const FORWARDED_COMPUTER_TOOLS: ForwardedTool[] = COMPUTER_TOOL_DECLARATIONS.map(forwardedFromDeclaration)

export const COMPUTER_TOOL_NAME_SET: ReadonlySet<string> = new Set(COMPUTER_TOOL_DECLARATIONS.map(d => d.name))
