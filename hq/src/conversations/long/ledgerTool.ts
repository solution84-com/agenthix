/**
 * The lead's `ledger` tool (long conversations spec, The ledger): what it decides, what it takes on to do later,
 * and what the person asks it to keep go into the conversation's ledger, which survives every compaction. Marking an
 * entry done trims it to one line. It has no operation of its own: its answer is tied to the turn that asked.
 */
import { z } from 'zod'
import type { ConversationTool, ToolCallOutcome, TurnCapability } from '../contract'
import { ENTRY_MAX_CHARS } from './ledgerHead'
import { ledger as defaultLedger, type Ledger } from './ledger'
import { partFilterOf, type PartFilter } from '../members/parts'
import { ledgerForPart } from './partSegments'
import { placesOfTurn } from '../coordinator/turnPlaces'

export const LEDGER_TOOL = 'ledger'

const input = z.object({
  kind: z.enum(['decision', 'obligation', 'keep']).optional()
    .describe('decision: something settled, with its reason. obligation: something you said you would do later. keep: something the person asked you to keep'),
  text: z.string().min(1).max(ENTRY_MAX_CHARS).optional().describe('The entry in one or two sentences, with the names and numbers it needs'),
  done: z.string().min(1).optional().describe('The id of an entry that is now done (an obligation carried out), instead of a new entry'),
})

const DESCRIPTION = "Add an entry to this conversation's ledger, which survives folding; or pass `done` with an entry's id once it is carried out."

function usable(capability: TurnCapability): boolean {
  return capability.trigger !== 'REPORT' && capability.expiresAt > Date.now()
}

const done = (capability: TurnCapability, result: unknown): ToolCallOutcome => ({ status: 'done', operationId: capability.turnId, result })

/** What the calling turn's part may be given, and so what it may mark; the whole conversation where nothing is cut. */
export type PartOfTurn = (capability: TurnCapability) => Promise<PartFilter>
const livePart: PartOfTurn = capability => partFilterOf(capability.conversationId, capability.channelId ?? null)

export function createLedgerTool(ledger: Ledger = defaultLedger, partOf: PartOfTurn = livePart, visible: typeof ledgerForPart = ledgerForPart): ConversationTool {
  return {
    name: LEDGER_TOOL,
    area: 'conversation',
    input,
    async offered(capability) {
      return usable(capability)
    },
    async describe() {
      return DESCRIPTION
    },
    async run(capability, raw) {
      if (!usable(capability)) return { status: 'refused', reason: 'The ledger is not open to this reply' }
      const parsed = input.safeParse(raw ?? {})
      if (!parsed.success) return { status: 'refused', reason: `The arguments do not fit ledger: ${parsed.error.issues.map(i => i.message).join('; ')}` }
      const { kind, text, done: doneId } = parsed.data
      // Where a turn is cut to a part, so is its ledger: it marks only an entry it could be shown, and what it adds
      // carries the places of everything it had read, and its part (adr-0206).
      const part = await partOf(capability)
      if (doneId) {
        if (!part.all && !(await visible(capability.conversationId, await ledger.entries(capability.conversationId), part)).some(e => e.id === doneId)) {
          return { status: 'refused', reason: `There is no open ledger entry ${doneId}` }
        }
        const marked = await ledger.markDone(capability.conversationId, doneId)
        return marked ? done(capability, { done: doneId }) : { status: 'refused', reason: `There is no open ledger entry ${doneId}` }
      }
      if (!kind || !text) return { status: 'refused', reason: 'Give the entry\'s kind and text, or the id of an entry that is done' }
      const label = part.all ? {} : { places: placesOfTurn(capability.turnId) ?? ['unknown:'], ...(part.channelId ? { channel: part.channelId } : {}) }
      const id = await ledger.add(capability.conversationId, { kind, text, ...label })
      return id ? done(capability, { kept: id }) : { status: 'refused', reason: 'This conversation is gone' }
    },
  }
}

export const ledgerTool = createLedgerTool()
