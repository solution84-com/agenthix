import { describe, expect, it } from 'vitest'
import { parseProjectLocks } from '../projectLocks.js'

describe('the locked projects a site reports', () => {
  it('are read with when they were locked, or until when their work may go on', () => {
    const its = { project: 'p1', why: 'move' as const, from: 'agenthix-2', to: 'agenthix-1' }
    const locks = [{ ...its, since: '2026-10-14T09:05:00.000Z' }, { ...its, project: 'p2', until: '2026-10-14T09:15:00.000Z' }]
    expect(parseProjectLocks(locks)).toEqual(locks)
  })

  it('leave out what does not read', () => {
    const its = { project: 'p1', why: 'move', from: 'agenthix-2', to: 'agenthix-1' }
    for (const v of [undefined, null, 'p1', [null], [its], [{ ...its, since: 'today' }], [{ ...its, why: 'other', since: '2026-10-14T09:05:00.000Z' }]]) expect(parseProjectLocks(v)).toEqual([])
  })
})
