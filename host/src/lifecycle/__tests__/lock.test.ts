import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { StateFolder } from '../../state/folder'
import type { StoredSite } from '../../service/context'
import { readUpgrades, writeUpgrades, type UnderWay } from '../../upgrades/settings'
import { changeLock, lock, readLock, refuseWhileLocked, takeOverUpgradeRecords, unlock } from '../lock'

let root: string
let ctx: { state: StateFolder; now: () => Date }
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lock-'))
  ctx = { state: new StateFolder(root), now: () => new Date('2026-01-05T03:00:00.000Z') }
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

const upgrade = { why: 'upgrade', target: 'hq', from: '0.2.1', to: '0.3.0' } as const
const backup = { id: 'b1', takenAt: '2026-01-05T03:01:00.000Z' }

describe('the lock @SC-2677', () => {
  it('refuses everything until its change ends', () => {
    refuseWhileLocked(ctx)
    const { id } = lock(ctx, upgrade)
    expect(() => refuseWhileLocked(ctx)).toThrow('because the upgrade to 0.3.0 has not ended')
    expect(() => lock(ctx, { why: 'restore', target: 'hq', restoring: backup.takenAt })).toThrow('locked')
    unlock(ctx, id)
    refuseWhileLocked(ctx)
  })

  it('lets nothing be changed before there is a backup', () => {
    const { id } = lock(ctx, upgrade)
    expect(() => changeLock(ctx, id, (l) => { l.stage = 'changing' })).toThrow('before its backup')
    expect(readLock(ctx)?.stage).toBe('start')
    changeLock(ctx, id, (l) => { l.backup = backup; l.stage = 'changing' })
    expect(readLock(ctx)?.stage).toBe('changing')
  })

  it.each(['changing', 'trial'] as const)('stays while what is here is not known to be whole (%s)', (stage) => {
    const { id } = lock(ctx, upgrade)
    changeLock(ctx, id, (l) => { l.backup = backup; l.stage = stage })
    expect(() => unlock(ctx, id)).toThrow('stays locked')
    expect(readLock(ctx)).not.toBeNull()
  })

  it('is not changed or ended by a change that no longer holds it', () => {
    const first = lock(ctx, upgrade)
    unlock(ctx, first.id)
    lock(ctx, upgrade)
    expect(() => changeLock(ctx, first.id, () => {})).toThrow('no longer holds')
    expect(() => unlock(ctx, first.id)).toThrow('no longer holds')
  })
})

describe('what an earlier host service recorded', () => {
  const site = { name: 'home' } as unknown as StoredSite
  const underWay: UnderWay = { target: 'hq', to: '0.3.0', from: '0.2.1', hq: null, site, backupId: backup.id, backupTakenAt: backup.takenAt }

  it.each([
    ['an upgrade on trial', { underWay }, 'trial', backup],
    ['one that could not be put back', { underWay: { ...underWay, problem: 'the disk is full' } }, 'changing', backup],
    ['one that had only stopped things', { stopping: { target: 'hq', to: '0.3.0', from: '0.2.1', at: backup.takenAt } }, 'start', null],
  ] as const)('is taken over: %s', (_, was, stage, kept) => {
    writeUpgrades(ctx.state, s => { Object.assign(s, was) })
    takeOverUpgradeRecords(ctx)
    expect(readLock(ctx)).toMatchObject({ why: 'upgrade', from: '0.2.1', to: '0.3.0', stage, backup: kept })
    expect(readUpgrades(ctx.state)).toMatchObject({ underWay: null, stopping: null })
  })

  it('is taken over once, also when that was cut short', () => {
    writeUpgrades(ctx.state, (s) => { s.underWay = underWay })
    takeOverUpgradeRecords(ctx)
    const { id } = readLock(ctx)!
    writeUpgrades(ctx.state, (s) => { s.underWay = underWay })
    takeOverUpgradeRecords(ctx)
    expect(readLock(ctx)?.id).toBe(id)
    expect(readUpgrades(ctx.state).underWay).toBeNull()
  })

  it('leaves nothing locked when nothing was unfinished', () => {
    takeOverUpgradeRecords(ctx)
    expect(readLock(ctx)).toBeNull()
  })
})
