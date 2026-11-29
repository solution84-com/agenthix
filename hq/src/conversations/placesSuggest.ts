/**
 * `suggest_place` (agent knowledge spec, part 4, P5; adr-0152), deprecated: places are asked for, never added
 * (adr-0207), so it is offered to no turn and refused if called. A place is brought in by asking for work there
 * (start_work), admitted for the asker. It stays registered, so a call of it is refused by name rather than as a
 * tool that does not exist.
 */
import { z } from 'zod'
import { PLACE_TOOLS } from '../server/controlplane/knowledgeToolSchemas'
import type { ConversationTool } from './contract'
import { SUGGEST_PLACE_TOOL } from './placesProtocol'

export const PLACES_ARE_ASKED = 'suggest_place is not available: places are no longer added to a conversation. When the person asks for work in a place, start it there for them with start_work. Nothing was suggested.'

const definition = PLACE_TOOLS.find(t => t.name === SUGGEST_PLACE_TOOL)!

// Work is asked for in a place (start_work) instead (adr-0207).
/** @deprecated since 0.2; stops working in 2.0. Nothing replaces it. */
export const suggestPlaceTool: ConversationTool = {
  name: SUGGEST_PLACE_TOOL,
  area: 'conversation',
  input: z.object(definition.schema),
  offered: async () => false,
  describe: async () => definition.description ?? '',
  run: async () => ({ status: 'refused', reason: PLACES_ARE_ASKED }),
}

export const placeTools: ConversationTool[] = [suggestPlaceTool]
