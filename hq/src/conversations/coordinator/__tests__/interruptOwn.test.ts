/**
 * Interrupt stops only the sender's own reply (collaboration safeguards, section 8): a turn acting for someone else is
 * never stopped; a turn acting for no one is the sender's only when nobody else is in the conversation.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {} }))
vi.mock('../../members/reading', () => ({ peopleIn: vi.fn() }))

import { actsFor, interruptOwnTurn, type InterruptOwnDeps } from '../interruptOwn'

const deps = (turn: { id: string; actingUserId: string | null } | null, people: string[]): InterruptOwnDeps & { stop: ReturnType<typeof vi.fn> } => ({
  activeTurn: vi.fn(async () => turn), people: vi.fn(async () => people), stop: vi.fn(async () => undefined),
})

describe('whose reply an Interrupt stops', () => {
  it('the sender\'s own; never someone else\'s', () => {
    expect(actsFor('sam', 'sam', ['sam', 'mia'])).toBe(true)
    expect(actsFor('sam', 'mia', ['sam', 'mia'])).toBe(false)
  })

  it('a turn for no one: only when the sender is alone in the conversation', () => {
    expect(actsFor(null, 'sam', ['sam'])).toBe(true)
    expect(actsFor(null, 'sam', [])).toBe(true)
    expect(actsFor(null, 'sam', ['sam', 'mia'])).toBe(false)
  })

  it('stops the very turn it checked, and nothing when it is not theirs or none runs', async () => {
    const own = deps({ id: 't-sam', actingUserId: 'sam' }, ['sam', 'mia'])
    expect(await interruptOwnTurn('c1', 'sam', own)).toBe(true)
    expect(own.stop).toHaveBeenCalledWith('c1', 't-sam')
    const others = deps({ id: 't-sam', actingUserId: 'sam' }, ['sam', 'mia'])
    expect(await interruptOwnTurn('c1', 'mia', others)).toBe(false)
    expect(others.stop).not.toHaveBeenCalled()
    const none = deps(null, ['sam'])
    expect(await interruptOwnTurn('c1', 'sam', none)).toBe(false)
  })
})
