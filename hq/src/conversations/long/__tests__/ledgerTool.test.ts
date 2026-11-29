/** The lead's `ledger` tool (long conversations spec, The ledger): adds an entry, marks one done, refuses a report turn. */
import { describe, it, expect, vi } from 'vitest'
import { createLedgerTool } from '../ledgerTool'
import { WHOLE } from '../../members/parts'

import type { Ledger } from '../ledger'
import { turnCapability } from '../../../server/controlplane/__tests__/turnFixtures'
import { partFilterFrom } from '../../members/parts'
import { noteTurnPlaces, forgetTurnPlaces } from '../../coordinator/turnPlaces'

/** Nothing is cut: the flag off, as these tests were written. */
const whole = async () => WHOLE

function fakeLedger(): Ledger {
  return {
    record: vi.fn(), closeOperation: vi.fn(), head: vi.fn(), entries: vi.fn(),
    add: vi.fn(async () => 'L4'),
    markDone: vi.fn(async (_c: string, id: string) => id === 'L2'),
  }
}

describe('the ledger tool @SC-981', () => {
  it('keeps a decision and answers with its id', async () => {
    const ledger = fakeLedger()
    const capability = turnCapability({ turnId: 't1', actingUserId: 'u1' })
    const outcome = await createLedgerTool(ledger, whole).run(capability, { kind: 'decision', text: 'Ship Friday, QA signed off' }, { signal: new AbortController().signal })
    expect(outcome).toEqual({ status: 'done', operationId: 't1', result: { kept: 'L4' } })
    expect(ledger.add).toHaveBeenCalledWith(capability.conversationId, { kind: 'decision', text: 'Ship Friday, QA signed off' })
  })

  it('marks an entry done, and says when there is no such entry', async () => {
    const tool = createLedgerTool(fakeLedger(), whole)
    const capability = turnCapability({ turnId: 't1', actingUserId: 'u1' })
    expect(await tool.run(capability, { done: 'L2' }, { signal: new AbortController().signal })).toMatchObject({ status: 'done' })
    expect(await tool.run(capability, { done: 'L9' }, { signal: new AbortController().signal })).toMatchObject({ status: 'refused' })
    expect(await tool.run(capability, { kind: 'keep' }, { signal: new AbortController().signal })).toMatchObject({ status: 'refused' })
  })

  it('is not offered to a turn that answers no one', async () => {
    const tool = createLedgerTool(fakeLedger(), whole)
    expect(await tool.offered(turnCapability({ trigger: 'REPORT', actingUserId: null }))).toBe(false)
    expect(await tool.offered(turnCapability({ actingUserId: 'u1' }))).toBe(true)
  })
})

describe('the ledger tool in a turn cut to its part', () => {
  const capability = turnCapability({ turnId: 'turn-9', actingUserId: 'sam' })
  const shared = async () => partFilterFrom(null, new Map([['sam', new Set(['project:storefront'])], ['mia', new Set(['project:storefront'])]]))
  const signal = { signal: new AbortController().signal }

  it('labels what it keeps with the places its turn had read, and with nobody\'s when hq cannot say', async () => {
    const ledger = fakeLedger()
    noteTurnPlaces('turn-9', ['project:storefront'])
    await createLedgerTool(ledger, shared).run(capability, { kind: 'decision', text: 'Ship Friday' }, signal)
    expect(ledger.add).toHaveBeenLastCalledWith(capability.conversationId, { kind: 'decision', text: 'Ship Friday', places: ['project:storefront'] })
    forgetTurnPlaces('turn-9')
    await createLedgerTool(ledger, shared).run(capability, { kind: 'decision', text: 'Ship Friday' }, signal)
    expect(ledger.add).toHaveBeenLastCalledWith(capability.conversationId, { kind: 'decision', text: 'Ship Friday', places: ['unknown:'] })
  })

  it('marks done only an entry its part could be shown: another is answered as one that is not there', async () => {
    const ledger = fakeLedger()
    const visible = vi.fn(async () => [{ id: 'L2', kind: 'obligation' as const, text: 'x', at: '' }])
    const tool = createLedgerTool(ledger, shared, visible)
    expect((await tool.run(capability, { done: 'L2' }, signal)).status).toBe('done')
    const hidden = await tool.run(capability, { done: 'L7' }, signal)
    expect(hidden).toEqual({ status: 'refused', reason: 'There is no open ledger entry L7' })
    expect(ledger.markDone).toHaveBeenCalledTimes(1)
  })
})
