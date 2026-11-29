/**
 * Summaries kept per source place (the unit's collaboration spec, section 6; security rules 4 and 15): a segment, the
 * ledger head stored with it and the ledger itself reach an agent only through its part's filter, and a fold writes
 * one segment per set of source places, each summarised from its own readers' material alone.
 */
import { describe, expect, it } from 'vitest'
import { partFilterFrom, WHOLE } from '../../members/parts'
import type { AccessByPerson } from '../../members/rule'
import { compactionBlock, type OpenedSegment } from '../block'
import { foldGroups, pastForGroup } from '../compactor'
import type { KeptEntry } from '../ledgerHead'
import { channelWindow, labelEntries, ledgerForPart, segmentsForPart, type LedgerLabelDeps } from '../partSegments'

const STOREFRONT = 'project:storefront'
const PAYMENTS = 'project:payments'
const people = (map: Record<string, string[]>): AccessByPerson => new Map(Object.entries(map).map(([id, places]) => [id, new Set(places)]))
const main = partFilterFrom(null, people({ sam: [STOREFRONT, PAYMENTS], mia: [STOREFRONT] }))
const withLeo = partFilterFrom(null, people({ sam: [STOREFRONT, PAYMENTS], mia: [STOREFRONT], leo: [] }))

const entry = (id: string, more: Partial<KeptEntry> = {}): KeptEntry => ({ id, kind: 'decision', text: `entry ${id}`, at: '2026-11-26T10:00:00.000Z', ...more })
const deps: LedgerLabelDeps = {
  operations: async (_c, ids) => ids.filter(id => id !== 'op-gone').map(id => ({ id, sourcePlaces: [id === 'op-pay' ? PAYMENTS : STOREFRONT], channelId: id === 'op-pay' ? 'ch-pay' : null })),
  mainMessages: async (_c, seqs) => seqs.map(seq => ({ seq, sourcePlaces: seq === 7 ? [PAYMENTS] : [] })),
  home: async () => ({ home: 'PROJECT', projectId: 'storefront', openedById: 'sam' }),
}
const segment = (id: string, lastSeq: number, sourcePlaces: string[], ledgerHead: KeptEntry[] = []): OpenedSegment => ({
  id, firstSeq: lastSeq - 9, lastSeq, firstAt: '2026-11-26T09:00:00.000Z', lastAt: '2026-11-26T09:30:00.000Z',
  brief: `brief of ${id}`, summary: `summary of ${id}`, ledgerHead, sourcePlaces, channelId: null,
})

describe('a ledger entry\'s label', () => {
  it('is the one hq kept with it', async () => {
    const [l] = await labelEntries('conv', [entry('L1', { places: [PAYMENTS], channel: 'ch-pay' })], deps)
    expect(l).toMatchObject({ sourcePlaces: [PAYMENTS], channelId: 'ch-pay' })
  })

  it('for one kept before labels: its operation\'s, else its message\'s, else the home\'s; never none by default', async () => {
    const labelled = await labelEntries('conv', [
      entry('L1', { kind: 'open-operation', operationId: 'op-pay' }), entry('L2', { sourceSeq: 7 }), entry('L3', { sourceSeq: 3 }), entry('L4'),
      entry('L5', { kind: 'open-operation', operationId: 'op-gone' }),
    ], deps)
    expect(labelled.map(l => l.sourcePlaces)).toEqual([[PAYMENTS], [PAYMENTS], [], [STOREFRONT], ['unknown:']])
    expect(labelled[0]!.channelId).toBe('ch-pay')
  })

  it('reads an unlabelled entry as nobody\'s when the conversation cannot be read', async () => {
    const [l] = await labelEntries('conv', [entry('L1')], { ...deps, home: async () => null })
    expect(l!.sourcePlaces).toEqual(['unknown:'])
  })
})

describe('what a part is given of the folded past', () => {
  const head = [entry('L1', { places: [] }), entry('L2', { places: [PAYMENTS] }), entry('L3'), entry('L4', { places: [], channel: 'ch-pay' })]

  it('cuts the ledger entry by entry', async () => {
    expect((await ledgerForPart('conv', head, main, deps)).map(e => e.id)).toEqual(['L1', 'L3'])
    // Leo cannot access the home: an entry kept before labels is the home's, and is no longer given.
    expect((await ledgerForPart('conv', head, withLeo, deps)).map(e => e.id)).toEqual(['L1'])
    expect(await ledgerForPart('conv', head, WHOLE, deps)).toHaveLength(4)
  })

  it('gives a segment only if every reader can access every place it folds, with its stored head cut the same way', async () => {
    const stored = [segment('s1', 10, [STOREFRONT], head), segment('s2', 20, [STOREFRONT, PAYMENTS]), segment('s3', 20, [])]
    const seen = await segmentsForPart({ id: 'conv' }, stored, main, deps)
    expect(seen.map(s => s.id)).toEqual(['s1', 's3'])
    expect(seen[0]!.ledgerHead.map(e => e.id)).toEqual(['L1', 'L3'])
    expect((await segmentsForPart({ id: 'conv' }, stored, withLeo, deps)).map(s => s.id)).toEqual(['s3'])
    expect(await segmentsForPart({ id: 'conv' }, stored, WHOLE, deps)).toHaveLength(3)
  })

  it('rule 17 for what is folded: a channel\'s part is given no summary of the main conversation, and only its own ledger entries', async () => {
    const payments = partFilterFrom('ch-pay', people({ sam: [STOREFRONT, PAYMENTS] }))
    // A main segment folds everyone's words, Mia's included; its readers could all read it, and it is still not given.
    expect(await segmentsForPart({ id: 'conv' }, [segment('s1', 10, []), segment('s2', 20, [STOREFRONT])], payments, deps)).toEqual([])
    expect((await ledgerForPart('conv', head, payments, deps)).map(e => e.id)).toEqual(['L4'])
  })

  it('never gives a part a segment of another channel', async () => {
    const other = { ...segment('s9', 30, []), channelId: 'ch-pay' }
    expect(await segmentsForPart({ id: 'conv' }, [other], main, deps)).toEqual([])
  })
})

describe("a channel's own segments", () => {
  const SAM = 'person:sam'
  const inChannel = (id: string, channelId: string, lastSeq: number, sourcePlaces: string[], ledgerHead: KeptEntry[] = []) => ({ ...segment(id, lastSeq, sourcePlaces, ledgerHead), channelId })
  const payments = partFilterFrom('ch-pay', people({ sam: [STOREFRONT, PAYMENTS] }))

  it("are given to that channel's turns, with only that channel's ledger entries", async () => {
    const head = [entry('L1', { places: [] }), entry('L4', { places: [PAYMENTS], channel: 'ch-pay' }), entry('L5', { places: [SAM], channel: 'ch-sam' })]
    const stored = [segment('m1', 10, []), inChannel('p1', 'ch-pay', 6, [PAYMENTS], head), inChannel('q1', 'ch-sam', 4, [SAM])]
    const seen = await segmentsForPart({ id: 'conv' }, stored, payments, deps)
    expect(seen.map(s => s.id)).toEqual(['p1'])
    expect(seen[0]!.ledgerHead.map(e => e.id)).toEqual(['L4'])
  })

  it("never reach a main-conversation turn, even one whose readers could all read them", async () => {
    const onlySam = partFilterFrom(null, people({ sam: [STOREFRONT, PAYMENTS, SAM] }))
    expect(await segmentsForPart({ id: 'conv' }, [inChannel('p1', 'ch-pay', 6, [PAYMENTS]), inChannel('q1', 'ch-sam', 4, [SAM])], onlySam, deps)).toEqual([])
  })

  it("of a Private channel reach only its person's turns there", async () => {
    const samPrivate = partFilterFrom('ch-sam', people({ sam: [STOREFRONT, SAM] }))
    const miaPrivate = partFilterFrom('ch-mia', people({ mia: [STOREFRONT, 'person:mia'] }))
    const stored = [inChannel('q1', 'ch-sam', 4, [SAM])]
    expect((await segmentsForPart({ id: 'conv' }, stored, samPrivate, deps)).map(s => s.id)).toEqual(['q1'])
    expect(await segmentsForPart({ id: 'conv' }, stored, miaPrivate, deps)).toEqual([])
  })

  it('are not given once the channel gains a reader who cannot access everything a segment folds', async () => {
    // Sam's reply in the Payments channel drew on Storefront; Leo can access Payments, not Storefront.
    const stored = [inChannel('p1', 'ch-pay', 6, [PAYMENTS]), inChannel('p2', 'ch-pay', 6, [PAYMENTS, STOREFRONT])]
    expect((await segmentsForPart({ id: 'conv' }, stored, payments, deps)).map(s => s.id)).toEqual(['p1', 'p2'])
    const withLeoIn = partFilterFrom('ch-pay', people({ sam: [STOREFRONT, PAYMENTS], leo: [PAYMENTS] }))
    expect((await segmentsForPart({ id: 'conv' }, stored, withLeoIn, deps)).map(s => s.id)).toEqual(['p1'])
  })

  it("give a channel's summariser only that channel's earlier segments and ledger entries", async () => {
    const segments = [segment('m1', 10, [PAYMENTS]), inChannel('p1', 'ch-pay', 6, [PAYMENTS]), inChannel('o1', 'ch-other', 6, [PAYMENTS])]
    const head = [entry('L1', { places: [PAYMENTS] }), entry('L4', { places: [PAYMENTS], channel: 'ch-pay' }), entry('L6', { places: [PAYMENTS], channel: 'ch-other' })]
    const label = (c: string, e: readonly KeptEntry[]) => labelEntries(c, e, deps)
    const past = await pastForGroup('conv', { places: [PAYMENTS], seqs: [7] }, segments, head, label, 'ch-pay')
    expect(past.segments.map(s => s.id)).toEqual(['p1'])
    expect(past.head.map(e => e.id)).toEqual(['L4'])
  })

  it("leave the channel's turn its own messages after the channel's latest fold, whatever the main conversation folded", () => {
    const own = [{ seq: 5 }, { seq: 6 }, { seq: 7 }, { seq: 8 }]
    const stored = [{ lastSeq: 20, channelId: null }, { lastSeq: 6, channelId: 'ch-pay' }, { lastSeq: 7, channelId: 'ch-other' }]
    expect(channelWindow(own, stored, 'ch-pay')).toEqual([{ seq: 7 }, { seq: 8 }])
    expect(channelWindow(own, [], 'ch-pay')).toEqual(own)
  })
})

describe('one segment per set of source places', () => {
  const rows = [
    { seq: 1, sourcePlaces: [] }, { seq: 2, sourcePlaces: [STOREFRONT] }, { seq: 3, sourcePlaces: [PAYMENTS, STOREFRONT] },
    { seq: 4, sourcePlaces: [] }, { seq: 5, sourcePlaces: [STOREFRONT, PAYMENTS] },
  ]

  it('makes a group for each set the fold\'s messages carry, given every message whose places are among its own', () => {
    // A reader of a group's segment can access every place it carries, so they read every message within them.
    expect(foldGroups(rows)).toEqual([
      { places: [], seqs: [1, 4] }, { places: [STOREFRONT], seqs: [1, 2, 4] }, { places: [PAYMENTS, STOREFRONT].sort(), seqs: [1, 2, 3, 4, 5] },
    ])
  })

  it('writes no narrower group that nobody in the conversation needs: everyone reads a wider one', () => {
    // Everyone can access Storefront, not Payments: a summary of what carries no place would be read by nobody.
    expect(foldGroups(rows, places => places.every(p => p === STOREFRONT))).toEqual([
      { places: [STOREFRONT], seqs: [1, 2, 4] }, { places: [PAYMENTS, STOREFRONT].sort(), seqs: [1, 2, 3, 4, 5] },
    ])
  })

  it("folds a one-person conversation into one segment, the person's words with the answers, as before shared conversations", () => {
    const HOME = 'person:sam'
    const talk = [{ seq: 1, sourcePlaces: [] }, { seq: 2, sourcePlaces: [HOME] }, { seq: 3, sourcePlaces: [] }, { seq: 4, sourcePlaces: [HOME] }]
    expect(foldGroups(talk, places => places.every(p => p === HOME))).toEqual([{ places: [HOME], seqs: [1, 2, 3, 4] }])
  })

  it('gives each group\'s summariser only earlier segments and ledger entries whose places are among its own', async () => {
    const segments = [segment('s1', 10, []), segment('s2', 10, [STOREFRONT]), segment('s3', 10, [PAYMENTS])]
    const head = [entry('L1', { places: [] }), entry('L2', { places: [PAYMENTS] }), entry('L3', { places: [STOREFRONT] }), entry('L4', { places: [], channel: 'ch-pay' })]
    const label = (c: string, e: readonly KeptEntry[]) => labelEntries(c, e, deps)

    const plain = await pastForGroup('conv', { places: [], seqs: [1] }, segments, head, label)
    expect(plain.segments.map(s => s.id)).toEqual(['s1'])
    expect(plain.head.map(e => e.id)).toEqual(['L1'])

    const storefront = await pastForGroup('conv', { places: [STOREFRONT], seqs: [2] }, segments, head, label)
    expect(storefront.segments.map(s => s.id)).toEqual(['s1', 's2'])
    expect(storefront.head.map(e => e.id)).toEqual(['L1', 'L3'])
  })

  it('shows every segment of the latest span in full, and one alone exactly as before', () => {
    const one = compactionBlock([segment('s1', 10, [])])!
    expect(one).toContain('## The latest segment, in full\ns1 (messages 1–10')
    expect(one).not.toContain('Earlier segments')
    const several = compactionBlock([segment('s0', 10, []), segment('s1', 20, []), segment('s2', 20, [STOREFRONT])])!
    expect(several).toContain('- s0 (messages 1–10')
    expect(several).toContain('summary of s1')
    expect(several).toContain('summary of s2')
    expect(compactionBlock([])).toBeNull()
  })
})
