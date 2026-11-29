/**
 * hq routes (the unit's collaboration spec, section 5; security rule 3): a record goes to the main conversation only
 * if every person in it can access every one of its source places, otherwise to that place's channel, opened then,
 * by hq, from the label hq set. Every read is on the caller's own connection.
 */
import { describe, expect, it, vi } from 'vitest'
import { accessIn, partOfTurn, routeIn } from '../routing'

const STOREFRONT = 'project:storefront'
const PAYMENTS = 'project:payments'
const LAB = 'project:lab'

/** A connection over one conversation's facts: who is in it, which projects each is a member of, its channels. */
function connection(people: Record<string, string[]>, channels: Record<string, string> = {}) {
  const opened: string[] = []
  const tx = {
    conversationMember: { findMany: vi.fn(async () => Object.keys(people).map(personId => ({ personId }))) },
    project: {
      findMany: vi.fn(async ({ where }: { where: { AND: [{ id: { in: string[] } }, { OR: [{ members: { some: { userId: string } } }, unknown] }] } }) => {
        const userId = where.AND[1].OR[0].members.some.userId
        return where.AND[0].id.in.filter(id => (people[userId] ?? []).includes(id)).map(id => ({ id }))
      }),
    },
    conversationChannel: {
      upsert: vi.fn(async ({ where }: { where: { conversationId_place: { place: string } } }) => {
        const place = where.conversationId_place.place
        if (!channels[place]) { channels[place] = `ch-${place}`; opened.push(place) }
        return { id: channels[place] }
      }),
    },
  }
  return { tx: tx as never, opened, upsert: tx.conversationChannel.upsert }
}

const samAndMia = { sam: ['storefront', 'payments'], mia: ['storefront'] }

describe('the one rule, at write @SC-2279', () => {
  it('leaves in the main conversation a record with no place, or of a place every person can access', async () => {
    const c = connection(samAndMia)
    expect(await routeIn(c.tx, 'conv', [])).toBeNull()
    expect(await routeIn(c.tx, 'conv', [STOREFRONT])).toBeNull()
    expect(c.upsert).not.toHaveBeenCalled()
  })

  it('sends a record of a place someone cannot access to that place\'s channel, opening it the first time only', async () => {
    const c = connection(samAndMia)
    expect(await routeIn(c.tx, 'conv', [PAYMENTS])).toEqual({ channelId: `ch-${PAYMENTS}`, place: PAYMENTS })
    expect(await routeIn(c.tx, 'conv', [STOREFRONT, PAYMENTS])).toEqual({ channelId: `ch-${PAYMENTS}`, place: PAYMENTS })
    expect(c.opened).toEqual([PAYMENTS])
  })

  it('sends the home\'s own work to the home\'s channel once someone without the home is in the conversation', async () => {
    const c = connection({ ...samAndMia, leo: [] })
    expect(await routeIn(c.tx, 'conv', [STOREFRONT])).toMatchObject({ place: STOREFRONT })
  })

  it('puts a record of several such places in the channel of the first in order', async () => {
    const c = connection({ sam: ['payments', 'lab'], mia: ['lab'], leo: ['payments'] })
    expect(await routeIn(c.tx, 'conv', [PAYMENTS, LAB])).toMatchObject({ place: LAB })
  })

  it('keeps someone\'s own space to them: a record of it goes to their Private channel where anyone else is a member', async () => {
    const c = connection(samAndMia)
    expect(await routeIn(c.tx, 'conv', ['person:mia'])).toMatchObject({ place: 'person:mia' })
    expect(await routeIn(connection({ mia: [] }).tx, 'conv', ['person:mia'])).toBeNull()
  })

  it('opens no channel for a value that is not a place: the record stays, and its label hides it from everyone', async () => {
    const c = connection(samAndMia)
    expect(await routeIn(c.tx, 'conv', ['unknown:'])).toBeNull()
    expect(c.upsert).not.toHaveBeenCalled()
  })

  it('reads what each person can access on the connection it was given', async () => {
    const c = connection(samAndMia)
    const access = await accessIn(c.tx, 'conv', [STOREFRONT, PAYMENTS, 'person:sam'])
    expect([...access.get('sam')!].sort()).toEqual(['person:sam', PAYMENTS, STOREFRONT].sort())
    expect([...access.get('mia')!]).toEqual([STOREFRONT])
  })
})

describe('the part a turn answers in', () => {
  it('is the part of the messages it took', async () => {
    const findFirst = vi.fn(async () => ({ channelId: 'ch-pay' }))
    expect(await partOfTurn({ conversationMessage: { findFirst } } as never, 'conv', 'turn-1')).toBe('ch-pay')
    expect(await partOfTurn({ conversationMessage: { findFirst: async () => null } } as never, 'conv', 'turn-2')).toBeNull()
  })
})
