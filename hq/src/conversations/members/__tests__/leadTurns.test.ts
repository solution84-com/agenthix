/** Which waiting messages the lead may answer: none in a conversation of people only, none of someone who has gone. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {} }))

import { answerableByLead, isPeopleOnly, setAsideOf } from '../leadTurns'

const said = (id: string, authorId: string) => ({ id, authorId })
const withLead = { id: 'c1', home: 'PROJECT', agentId: 'kernel' }
const peopleOnly = { id: 'c1', home: 'PERSON', agentId: null }

describe('the lead and what it may answer @SC-2278', () => {
  it('never runs in a conversation of people only; a task\'s conversation is never one', () => {
    expect(isPeopleOnly(peopleOnly)).toBe(true)
    expect(isPeopleOnly(withLead)).toBe(false)
    expect(isPeopleOnly({ home: 'TASK', agentId: null })).toBe(false)
  })

  it('sets aside everything said in a conversation of people only', () => {
    expect(setAsideOf(peopleOnly, [said('m1', 'sam'), said('m2', 'mia')], ['sam', 'mia']).map(m => m.id)).toEqual(['m1', 'm2'])
  })

  it('sets aside the waiting messages of someone who has left, and no one else\'s', () => {
    expect(setAsideOf(withLead, [said('m1', 'leo'), said('m2', 'sam')], ['sam', 'mia']).map(m => m.id)).toEqual(['m1'])
  })

  it("sets aside nothing in a task's conversation or one with no member rows", () => {
    expect(setAsideOf({ ...withLead, home: 'TASK' }, [said('m1', 'leo')], [])).toEqual([])
    expect(setAsideOf(withLead, [said('m1', 'leo')], [])).toEqual([])
  })

  it('marks what it sets aside taken with no turn, in the same transaction, and hands on the rest', async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }))
    const tx = { conversationMember: { findMany: async () => [{ personId: 'sam' }] }, conversationMessage: { updateMany } } as never
    const left = await answerableByLead(tx, withLead, [said('m1', 'leo'), said('m2', 'sam')])
    expect(left.map(m => m.id)).toEqual(['m2'])
    expect(updateMany).toHaveBeenCalledWith({ where: { id: { in: ['m1'] }, turnId: null }, data: { queueState: 'TAKEN' } })
  })
})
