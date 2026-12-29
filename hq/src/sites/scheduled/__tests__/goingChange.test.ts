import { describe, expect, it } from 'vitest'
import { goingChangeOf } from '../goingChange'

const at = new Date('2026-11-07T14:02:00Z')
const letGo = new Date('2026-11-07T16:20:00Z')
const row = (resumedAt: Date | null = null) => [{ kind: 'upgrade', at, resumedAt }]
const UPGRADE = { kind: 'upgrade', since: at.toISOString() }

describe('a change to a site going on now', () => {
  it('is said while it lasts, whether the site has gone yet or not', () => {
    expect(goingChangeOf({ status: 'ONLINE', scheduledChanges: row() })).toEqual(UPGRADE)
    expect(goingChangeOf({ status: 'OFFLINE', lastSeenAt: at, scheduledChanges: row() })).toEqual(UPGRADE)
    expect(goingChangeOf({ status: 'OFFLINE', scheduledChanges: [] })).toBeNull()
    expect(goingChangeOf({ status: 'OFFLINE' })).toBeNull()
  })

  it('is still said after hq has let its runs go, until the site has been back', () => {
    expect(goingChangeOf({ status: 'OFFLINE', lastSeenAt: at, scheduledChanges: row(letGo) })).toEqual(UPGRADE)
    expect(goingChangeOf({ status: 'ONLINE', lastSeenAt: at, scheduledChanges: row(letGo) })).toBeNull()
    expect(goingChangeOf({ status: 'OFFLINE', lastSeenAt: new Date(letGo.getTime() + 60_000), scheduledChanges: row(letGo) })).toBeNull()
  })

  it('is not said of a site that was removed', () => {
    expect(goingChangeOf({ status: 'REVOKED', scheduledChanges: row() })).toBeNull()
  })
})
