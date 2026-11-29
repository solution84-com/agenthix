/**
 * suggest_place, deprecated (adr-0207: places are asked for, not added): still registered, so a call of it is
 * refused by name, but offered to no turn, and refused if called, writing nothing.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {} }))

import { turnCapability } from '../../server/controlplane/__tests__/turnFixtures'
import { conversationTools } from '../work/registry'
import { PLACES_ARE_ASKED, suggestPlaceTool } from '../placesSuggest'
import { placeSuggestionOf } from '../placesProtocol'

const signal = new AbortController().signal

describe('suggest_place @SC-1439', () => {
  it("stays one of the lead's registered tools", () => {
    expect(conversationTools().filter(t => t.name === 'suggest_place')).toHaveLength(1)
  })

  it('is offered to no turn, one that answers a person included', async () => {
    expect(await suggestPlaceTool.offered(turnCapability())).toBe(false)
    expect(await suggestPlaceTool.offered(turnCapability({ home: 'PROJECT', projectId: 'p-web' }))).toBe(false)
  })

  it('is refused if called, whatever it is asked, and says to start the work there instead', async () => {
    expect(await suggestPlaceTool.run(turnCapability(), { place: 'shop', why: 'x' }, { signal })).toEqual({ status: 'refused', reason: PLACES_ARE_ASKED })
    expect(await suggestPlaceTool.run(turnCapability(), {}, { signal })).toEqual({ status: 'refused', reason: PLACES_ARE_ASKED })
    expect(PLACES_ARE_ASKED).toContain('start_work')
  })
})

describe('a card from before, as a screen reads it @SC-1440', () => {
  it('is only an ACTION of suggest_place with a place target', () => {
    expect(placeSuggestionOf({ text: 'Remembered x', toolName: 'remember' })).toBeNull()
    expect(placeSuggestionOf({ text: 'x', toolName: 'suggest_place', target: { kind: 'task', id: 'T-1', label: 'x' } })).toBeNull()
    expect(placeSuggestionOf({
      text: 'Add a place to this conversation: Shop', toolName: 'suggest_place',
      target: { kind: 'place', id: 'p-shop', label: 'Shop', params: { level: 'shop', why: 'x' } },
    })).toMatchObject({ kind: 'suggest_place' })
  })
})
