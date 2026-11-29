/**
 * What the lead is told of places now they are asked for, not added (adr-0207): there is
 * no suggest_place and no *Add place…*, so nothing it reads names either, and the places block names, for the one
 * person who reads the turn's part, where work runs by default and the places the conversation already used.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {} }))

import { placesReaderOf, placesTurnBlock } from '../placesBlock'
import { leadBaseInstructions } from '../instructions'
import type { PlaceSummary } from '../../placesProtocol'

const shop: PlaceSummary = { kind: 'project', projectId: 'p-shop', name: 'Storefront', level: 'storefront' }
const yours: PlaceSummary = { kind: 'user', name: 'Your space', level: 'personal' }
const pay: PlaceSummary = { kind: 'project', projectId: 'p-pay', name: 'Payments', level: 'payments' }
const base = { agentName: 'Kernel', agentRole: null, placeLabel: 'the Storefront project (key SHOP)' }

describe('the places block, with places asked for', () => {
  it('names where work runs by default and the places already used, and never suggest_place or adding', () => {
    const text = placesTurnBlock({ own: yours, added: [pay], asked: true })
    expect(text).toContain('- Your space (its pages are named personal:): where work runs when the person names no place')
    expect(text).toContain('- Payments (its pages are named payments:): worked in earlier in this conversation')
    expect(text).toMatch(/Work can start in any place start_work lists/)
    expect(text).not.toMatch(/suggest_place|adds it|added by/)
  })

  it("in a task's conversation, names the places it holds and offers no suggest_place", () => {
    const text = placesTurnBlock({ own: shop, added: [] })
    expect(text).toContain("- Storefront (its pages are named storefront:): the conversation's own")
    expect(text).toContain("out of reach in a task's conversation")
    expect(text).not.toContain('suggest_place')
  })

  it('is named for the one person who reads a cut part, for nobody where several do, and as before where nothing is cut', () => {
    expect(placesReaderOf({ all: false, readers: ['mia'] })).toBe('mia')
    expect(placesReaderOf({ all: false, readers: ['sam', 'mia'] })).toBeNull()
    expect(placesReaderOf({ all: false, readers: [] })).toBeNull()
    expect(placesReaderOf({ all: true, readers: [] })).toBeUndefined()
  })
})

describe("the lead's instructions, with places asked for", () => {
  it('never name suggest_place, whoever reads and whatever else is on', () => {
    for (const text of [leadBaseInstructions(base), leadBaseInstructions({ ...base, othersRead: true }), leadBaseInstructions({ ...base, featuresOn: ['livePreview'] })]) {
      expect(text).not.toContain('suggest_place')
      expect(text).toMatch(/A place start_work does not list is out of reach/)
    }
  })
})
