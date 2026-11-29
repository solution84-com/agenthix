/**
 * The tool search in a conversation's reply (ADR-0193; lean agent context spec, §1, §4 and §5): a turn is shown its
 * must-have tools, and the tools that apply only now, in full; every other tool it may use is folded, found with
 * find_tools and called with use_tool. The tool list doesn't change within a conversation, so the cached prefix stays.
 */
import { z } from 'zod'
import {
  CONVERSATION_MUST_HAVES, FIND_TOOLS, FIND_TOOLS_DECLARATION, USE_TOOL, USE_TOOL_DECLARATION, nothingFoundNote,
  type FindToolsAnswer, type FoldedName, type ToolArea, type ToolSearchDeclaration,
} from '@agenthix/core'
import type { LeadToolCall, LeadToolDefinition, OfferedTool } from '../contract'
import { searchTools, type SearchOptions, type ToolEntry } from '../../tools/search'
import { backgroundNote, findBackgroundTools, type BackgroundTools } from './backgroundWorkTools'
import { ANSWER_APPROVAL, CANCEL_OPERATION, OFFER_LIVE_PREVIEW_TOOL } from './toolNames'
import { KEEP_LISTENING } from '../lead/voiceLogic'
import { SET_LISTENING_STYLE } from '../lead/listeningStyle'

/**
 * Offered only while they apply, and then shown: an approval waits, work runs, the person listens (or may change how
 * the agent listens), a live preview
 * can be offered, or something was folded (the compaction block names expand and messages).
 */
const SHOWN_WHILE_THEY_APPLY: ReadonlySet<string> = new Set([
  ANSWER_APPROVAL, CANCEL_OPERATION, KEEP_LISTENING, SET_LISTENING_STYLE, OFFER_LIVE_PREVIEW_TOOL, 'expand', 'messages',
])

const SHOWN: ReadonlySet<string> = new Set([...CONVERSATION_MUST_HAVES, ...SHOWN_WHILE_THEY_APPLY])

export function isShown(name: string): boolean {
  return SHOWN.has(name)
}

function inputOf(declaration: ToolSearchDeclaration): z.ZodType {
  return z.object(Object.fromEntries(Object.entries(declaration.args).map(([name, arg]) => {
    const base = arg.type === 'string' ? z.string() : z.record(z.string(), z.unknown())
    const described = base.describe(arg.description)
    return [name, arg.optional ? described.optional() : described]
  })))
}

export const FIND_TOOLS_DEFINITION: LeadToolDefinition = {
  name: FIND_TOOLS, description: FIND_TOOLS_DECLARATION.description, input: inputOf(FIND_TOOLS_DECLARATION),
}
export const USE_TOOL_DEFINITION: LeadToolDefinition = {
  name: USE_TOOL, description: USE_TOOL_DECLARATION.description, input: inputOf(USE_TOOL_DECLARATION),
}

/** What the turn shows, and what it folds; the two search tools join what it shows once anything is folded. */
export function fold(offered: readonly OfferedTool[]): { shown: LeadToolDefinition[]; folded: OfferedTool[] } {
  const folded = offered.filter(t => !isShown(t.name))
  const shown: LeadToolDefinition[] = offered.filter(t => isShown(t.name)).map(({ name, description, input }) => ({ name, description, input }))
  return { shown: folded.length > 0 ? [...shown, FIND_TOOLS_DEFINITION, USE_TOOL_DEFINITION] : shown, folded }
}

/** The areas of the folded tools, each once. */
export function foldedAreas(folded: readonly OfferedTool[]): ToolArea[] {
  return [...new Set(folded.map(t => t.area))]
}

/** The folded tools as the area lines name them. */
export function foldedNames(folded: readonly OfferedTool[]): FoldedName[] {
  return folded.map(({ name, area }) => ({ name, area }))
}

/** An index entry, its input as the JSON schema the native tool would have sent. */
export function entryOf(tool: OfferedTool): ToolEntry {
  return { name: tool.name, area: tool.area, description: tool.description, input: z.toJSONSchema(tool.input) }
}

/**
 * The turn's folded tools that match, searched as they always were, and after them, searched apart so they never
 * change what the turn's own search finds, those its background work would have (backgroundWorkTools.ts).
 */
export async function findTools(
  input: unknown, folded: readonly OfferedTool[], opts?: SearchOptions, background?: BackgroundTools,
): Promise<FindToolsAnswer> {
  const query = input && typeof input === 'object' ? (input as { query?: unknown }).query : undefined
  if (typeof query !== 'string') return { tools: [], note: nothingFoundNote() }
  const own = await searchTools(query, folded.map(entryOf), opts)
  const work = background ? await findBackgroundTools(query, background, opts) : []
  if (work.length > 0) return { tools: [...own, ...work], note: backgroundNote(background!.starters) }
  return own.length > 0 ? { tools: own } : { tools: [], note: nothingFoundNote() }
}

/** A call as it runs: a use_tool call is the call of the tool it names, marked as having come through use_tool. */
export interface ReadToolCall extends LeadToolCall { via?: typeof USE_TOOL }

/** The input as an object: one sent as an object, or as JSON text for one, as the site reads it; no input is none. */
function recordOf(input: unknown): Record<string, unknown> | null {
  if (input === undefined || input === null) return {}
  let value = input
  if (typeof input === 'string') {
    try { value = JSON.parse(input) } catch { return null }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : null
}

/**
 * A use_tool call as the call of the tool it names; any other call as it is. A `reason` given beside `input`, rather
 * than in it, goes in it: the tool at Ask reads it there. Input that is no object is kept as sent, so the tool's own
 * check refuses it rather than the tool running on {}.
 */
export function unwrapUseTool(call: LeadToolCall): ReadToolCall {
  if (call.name !== USE_TOOL || !call.input || typeof call.input !== 'object') return call
  const { name, input, reason } = call.input as { name?: unknown; input?: unknown; reason?: unknown }
  if (typeof name !== 'string' || name.trim() === '') return call
  const inner = recordOf(input)
  if (!inner) return { id: call.id, name: name.trim(), input, via: USE_TOOL }
  if (typeof reason === 'string' && inner.reason === undefined) inner.reason = reason
  return { id: call.id, name: name.trim(), input: inner, via: USE_TOOL }
}

/** The name the model called, which its result answers under. */
export function calledName(call: ReadToolCall): string {
  return call.via ?? call.name
}
