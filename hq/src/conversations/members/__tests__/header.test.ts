/** The header's members: everyone but the viewer, in the order they joined, the lead among them (members spec, *The header*). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: Error }))

import { othersInJoinOrder } from '../header'

const at = (minute: number) => new Date(Date.UTC(2026, 10, 26, 9, minute))

describe("the header's members @SC-2278", () => {
  it('lists everyone but the viewer by when they joined, with the lead as joining at the start', () => {
    const rows = [
      { kind: 'person' as const, id: 'sam', joinedAt: at(0) },
      { kind: 'person' as const, id: 'mia', joinedAt: at(5) },
      { kind: 'agent' as const, id: 'scout', joinedAt: at(9) },
    ]
    expect(othersInJoinOrder(rows, { id: 'kernel', startedAt: at(0) }, 'sam').map(o => o.id)).toEqual(['kernel', 'mia', 'scout'])
    expect(othersInJoinOrder(rows, { id: 'kernel', startedAt: at(0) }, 'mia').map(o => o.id)).toEqual(['kernel', 'sam', 'scout'])
  })

  it('lists the lead once when it also has a row, and no lead in a conversation of people only', () => {
    const rows = [{ kind: 'person' as const, id: 'sam', joinedAt: at(0) }, { kind: 'agent' as const, id: 'kernel', joinedAt: at(3) }]
    expect(othersInJoinOrder(rows, { id: 'kernel', startedAt: at(0) }, 'sam').map(o => o.id)).toEqual(['kernel'])
    expect(othersInJoinOrder([rows[0]!, { kind: 'person', id: 'leo', joinedAt: at(1) }], null, 'sam').map(o => o.id)).toEqual(['leo'])
  })
})
