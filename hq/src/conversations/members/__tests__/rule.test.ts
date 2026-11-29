/** The one reading rule's decisions (adr-0206; collaboration security rules 2 and 3, as far as a decision says them). */
import { describe, expect, it } from 'vitest'
import { hiddenPlacesOf, readersOfPart, routeRecord, seesRecord, showsInMain, type AccessByPerson } from '../rule'

const STOREFRONT = 'project:storefront'
const PAYMENTS = 'project:payments'
const SAMS = 'person:sam'

const can = (...places: string[]) => new Set(places)

describe('whether a viewer sees a record @SC-2281', () => {
  it('shows a record with no source place to every reader', () => {
    expect(seesRecord({ sourcePlaces: [] }, can())).toBe(true)
  })

  it('shows a record only to someone who can access its source place', () => {
    expect(seesRecord({ sourcePlaces: [STOREFRONT] }, can(STOREFRONT))).toBe(true)
    expect(seesRecord({ sourcePlaces: [STOREFRONT] }, can(PAYMENTS))).toBe(false)
  })

  it('needs every one of several source places, never just one', () => {
    expect(seesRecord({ sourcePlaces: [STOREFRONT, PAYMENTS] }, can(STOREFRONT))).toBe(false)
    expect(seesRecord({ sourcePlaces: [STOREFRONT, PAYMENTS] }, can(STOREFRONT, PAYMENTS))).toBe(true)
    expect(hiddenPlacesOf({ sourcePlaces: [STOREFRONT, PAYMENTS] }, can(STOREFRONT))).toEqual([PAYMENTS])
  })

  it("needs the channel's place too, whatever the record's own places say", () => {
    expect(seesRecord({ sourcePlaces: [], channelPlace: PAYMENTS }, can(STOREFRONT))).toBe(false)
    expect(seesRecord({ sourcePlaces: [STOREFRONT], channelPlace: PAYMENTS }, can(STOREFRONT))).toBe(false)
    expect(seesRecord({ sourcePlaces: [PAYMENTS], channelPlace: PAYMENTS }, can(PAYMENTS))).toBe(true)
  })

  it("hides someone's Private part from everyone else", () => {
    expect(seesRecord({ sourcePlaces: [SAMS], channelPlace: SAMS }, can('person:mia', STOREFRONT))).toBe(false)
  })

  it('hides a record whose place cannot be read as one, even from someone who claims it', () => {
    expect(seesRecord({ sourcePlaces: ['unknown:'] }, can('unknown:'))).toBe(false)
    expect(seesRecord({ sourcePlaces: [], channelPlace: 'team:x' }, can('team:x'))).toBe(false)
  })
})

describe('what shows in the main conversation (the one rule, at write)', () => {
  const samAndMia: AccessByPerson = new Map([['sam', can(STOREFRONT, PAYMENTS, SAMS)], ['mia', can(STOREFRONT)]])

  it("shows a person's own words, which carry no place", () => {
    expect(showsInMain([], samAndMia)).toBe(true)
  })

  it('shows work from a place every member can access', () => {
    expect(routeRecord([STOREFRONT], samAndMia)).toEqual({ part: 'main' })
  })

  it("sends work from a place one member cannot access to that place's channel", () => {
    expect(routeRecord([PAYMENTS], samAndMia)).toEqual({ part: 'channel', places: [PAYMENTS] })
    expect(showsInMain([PAYMENTS], samAndMia)).toBe(false)
  })

  it('keeps a record of several places out of the main conversation when any of them is not everyone\'s', () => {
    expect(routeRecord([STOREFRONT, PAYMENTS], samAndMia)).toEqual({ part: 'channel', places: [PAYMENTS] })
  })

  it("sends the home's own work to the home's channel once someone who cannot access the home is in", () => {
    const withLeo: AccessByPerson = new Map([...samAndMia, ['leo', can()]])
    expect(routeRecord([STOREFRONT], withLeo)).toEqual({ part: 'channel', places: [STOREFRONT] })
  })

  it("keeps work in a person's own space out of the main conversation as soon as anyone else is in", () => {
    expect(showsInMain([SAMS], samAndMia)).toBe(false)
    expect(showsInMain([SAMS], new Map([['sam', can(SAMS)]]))).toBe(true)
  })

  it('shows nothing sourced from a place when nobody is in the conversation, or the place cannot be read as one', () => {
    expect(showsInMain([STOREFRONT], new Map())).toBe(false)
    expect(showsInMain(['unknown:'], new Map([['sam', can('unknown:')]]))).toBe(false)
  })
})

describe('who reads a part', () => {
  const people: AccessByPerson = new Map([['sam', can(PAYMENTS)], ['mia', can()]])

  it('is every person for the main conversation', () => {
    expect(readersOfPart(null, people)).toEqual(['sam', 'mia'])
  })

  it("is only those who can access the place, for a place's channel", () => {
    expect(readersOfPart(PAYMENTS, people)).toEqual(['sam'])
    expect(readersOfPart('unknown:', people)).toEqual([])
  })
})
