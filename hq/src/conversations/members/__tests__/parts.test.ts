/**
 * What an agent may be given of a conversation, for the part it answers in (the unit's collaboration safeguards,
 * sections 1 and 3; security rules 4, 15, 16 and 17). Sam and Mia are in a Storefront conversation; only Sam can
 * access Payments; Leo joins later without Storefront.
 */
import { describe, expect, it } from 'vitest'
import { agentReads, everyReaderAccesses, type AccessByPerson } from '../rule'
import { othersReadPart, partFilterFrom, WHOLE } from '../parts'

const STOREFRONT = 'project:storefront'
const PAYMENTS = 'project:payments'
const LAB = 'project:lab'
const access = (people: Record<string, string[]>): AccessByPerson => new Map(Object.entries(people).map(([id, places]) => [id, new Set(places)]))

const samAndMia = access({ sam: [STOREFRONT, PAYMENTS, 'person:sam'], mia: [STOREFRONT, 'person:mia'] })
const withLeo = access({ sam: [STOREFRONT, PAYMENTS, 'person:sam'], mia: [STOREFRONT, 'person:mia'], leo: ['person:leo'] })
const main = (readers: AccessByPerson) => partFilterFrom(null, readers)
const record = (sourcePlaces: string[], channelId: string | null = null, extra: { role?: string; authorId?: string | null } = {}) => ({ sourcePlaces, channelId, ...extra })

describe('rule 15: agent reads are filtered by source place @SC-2284', () => {
  it('gives a main turn a place\'s record only while every member can access that place', () => {
    expect(main(samAndMia).sees(record([STOREFRONT]))).toBe(true)
    expect(main(samAndMia).sees(record([PAYMENTS]))).toBe(false)
    expect(main(samAndMia).sees(record([STOREFRONT, PAYMENTS]))).toBe(false)
    expect(main(samAndMia).sees(record([]))).toBe(true)
  })

  it('stops giving the main part a Storefront record from the moment someone without Storefront is a member', () => {
    expect(main(withLeo).sees(record([STOREFRONT]))).toBe(false)
    expect(main(withLeo).sees(record([], null, { role: 'PERSON', authorId: 'sam' }))).toBe(true)
  })

  it('gives a turn in Leo\'s Private part only what Leo may read: nothing of Storefront, nothing of another person\'s space', () => {
    const leoOnly = partFilterFrom('ch-leo', access({ leo: ['person:leo'] }))
    expect(leoOnly.sees(record([STOREFRONT]))).toBe(false)
    expect(leoOnly.sees(record(['person:sam']))).toBe(false)
    expect(leoOnly.sees(record(['person:leo'], 'ch-leo'))).toBe(true)
    expect(leoOnly.sees(record([]))).toBe(true)
  })

  it('never gives a part another channel\'s record, whatever its readers can access (rule 4: one channel per turn)', () => {
    const payments = partFilterFrom('ch-pay', access({ sam: [STOREFRONT, PAYMENTS, 'person:sam'] }))
    expect(payments.sees(record([PAYMENTS], 'ch-pay'))).toBe(true)
    expect(payments.sees(record(['person:sam'], 'ch-sam'))).toBe(false)
    expect(payments.sees(record([], 'ch-other'))).toBe(false)
    expect(main(samAndMia).sees(record([], 'ch-pay'))).toBe(false)
    expect(main(samAndMia).sees(record([STOREFRONT], 'ch-pay'))).toBe(false)
  })

  it('hides a record whose place cannot be read as one, and everything from a part nobody reads', () => {
    expect(main(samAndMia).sees(record(['storefront']))).toBe(false)
    expect(main(samAndMia).sees(record(['unknown:']))).toBe(false)
    expect(partFilterFrom('ch-gone', new Map()).sees(record([]))).toBe(false)
    expect(everyReaderAccesses([], new Map())).toBe(false)
  })

  it('asks each reader again about places a tool has just read, which the filter did not know', async () => {
    const part = partFilterFrom(null, samAndMia, async places => access({ sam: [...places], mia: places.filter(p => p !== LAB) }))
    expect(await part.seesPlaces([STOREFRONT])).toBe(true)
    expect(await part.seesPlaces([STOREFRONT, LAB])).toBe(false)
    // With nobody to ask, nothing a tool read is given.
    expect(await partFilterFrom(null, samAndMia).seesPlaces([STOREFRONT])).toBe(false)
  })
})

describe('rule 16: a reply drawn from a place is that place\'s for agents too', () => {
  it('a plain answer labelled Storefront is no longer given to a main turn once Leo is a member', () => {
    const answer = record([STOREFRONT], null, { role: 'AGENT' })
    expect(main(samAndMia).sees(answer)).toBe(true)
    expect(main(withLeo).sees(answer)).toBe(false)
  })
})

describe('rule 17: nobody outside a place speaks into it', () => {
  const payments = { channelId: 'ch-pay', readers: access({ sam: [STOREFRONT, PAYMENTS] }) }

  it('gives a channel\'s turn the main-conversation words of its own readers only', () => {
    expect(agentReads(record([], null, { role: 'PERSON', authorId: 'sam' }), payments)).toBe(true)
    expect(agentReads(record([], null, { role: 'PERSON', authorId: 'mia' }), payments)).toBe(false)
    expect(agentReads(record([], null, { role: 'PERSON', authorId: null }), payments)).toBe(false)
  })

  it('still gives it what an agent or hq wrote in the main conversation that its readers may all read', () => {
    expect(agentReads(record([STOREFRONT], null, { role: 'AGENT' }), payments)).toBe(true)
    expect(agentReads(record([LAB], null, { role: 'AGENT' }), payments)).toBe(false)
  })

  it('gives a main turn every member\'s words', () => {
    expect(main(samAndMia).sees(record([], null, { role: 'PERSON', authorId: 'mia' }))).toBe(true)
  })
})

describe('where others read', () => {
  it('is a part with more than one reader; never the unfiltered whole', () => {
    expect(othersReadPart(main(samAndMia))).toBe(true)
    expect(othersReadPart(partFilterFrom('ch-pay', access({ sam: [PAYMENTS] })))).toBe(false)
    expect(othersReadPart(WHOLE)).toBe(false)
    expect(WHOLE.sees(record([PAYMENTS], 'any'))).toBe(true)
  })
})

describe('a standing worker whose part gains a reader', () => {
  it('starts a fresh session: someone reads its part now who did not when its session began', async () => {
    const { partGainedReader } = await import('../parts')
    expect(partGainedReader(['sam'], ['mia', 'sam'])).toBe(true)
    expect(partGainedReader(['mia', 'sam'], ['mia', 'sam'])).toBe(false)
    // Losing a reader gives nobody anything new.
    expect(partGainedReader(['mia', 'sam'], ['sam'])).toBe(false)
  })

  it('takes a session that recorded nobody as one person\'s own', async () => {
    const { partGainedReader } = await import('../parts')
    expect(partGainedReader(null, ['sam'])).toBe(false)
    expect(partGainedReader(null, ['mia', 'sam'])).toBe(true)
  })
})
