/** A scheduled upgrade or restore and its lock: they end together, also when the host service stops at the worst moment. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { BackupStore } from '../../backups/store'
import * as take from '../../backups/take'
import { install } from '../../install/install'
import { ownerHandler } from '../../owner/dispatch'
import { deliverNotices } from '../../scheduled/notices'
import { scheduleChange, tickScheduled } from '../../scheduled/scheduler'
import { readStore, withStore } from '../../scheduled/store'
import { scheduleFix } from '../../upgrades/automatic'
import { changeLock, lock, readLock, unlock } from '../lock'
import { endLock } from '../underLock'
import '../../upgrades/operations'
import '../../backups/scheduledRestore'

const HOUR = 3600_000
let m: FakeMachine
const ask = (data: unknown) => ownerHandler(m.ctx)(data, () => {}) as Promise<Record<string, any>> // eslint-disable-line @typescript-eslint/no-explicit-any -- read as plain JSON
const site = () => m.backups.databases.get('agenthix_site')?.toString()
const now = (text: string) => m.backups.databases.set('agenthix_site', Buffer.from(text))
const later = () => new Date(m.ctx.now().getTime() + HOUR).toISOString()
const entry = () => readStore(m.ctx.state).entries[0]!
/** As the host service finds it after it stopped while the change ran. */
const stillRunning = () => withStore(m.ctx.state, (f) => { Object.assign(f.entries[0]!, { endedAt: null }); f.entries[0]!.change.state = 'running' })

beforeEach(async () => {
  m = fakeMachine()
  await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
  m.hq['scheduled-change'] = { ok: true, text: 'Taken.' }
})
afterEach(() => { vi.restoreAllMocks(); m.cleanup() })

describe('a scheduled restore @SC-2632', () => {
  const schedule = async () => {
    now('Monday')
    const monday = (await ask({ op: 'backup.take' })).result.backup.id
    now('Tuesday')
    await scheduleChange(m.ctx, { op: 'backup.restore', target: 'hq', source: { from: 'machine', backupId: monday } }, later(), { kind: 'machineAdmin' })
    await m.ctx.sleep(HOUR)
  }

  it('has ended before anyone is let in, so a restart right then never does it again over their work', async () => {
    await schedule()
    // What is still to do once people are let in: the host service stops there.
    let atUnlock: string | null = null
    vi.spyOn(take, 'copyToLocation').mockImplementation(() => { if (!readLock(m.ctx)) atUnlock = entry().endedAt; return Promise.resolve(true) })
    await tickScheduled(m.ctx)
    expect(atUnlock).not.toBeNull()
    expect([site(), entry().change.state]).toEqual(['Monday', 'done'])
    now('Wednesday')
    await tickScheduled(m.ctx)
    expect(site()).toBe('Wednesday')
  })

  it('cut short once it had changed something is ended, not begun again', async () => {
    await schedule()
    const backup = (await ask({ op: 'backup.take' })).result.backup
    await stillRunning()
    const { id } = lock(m.ctx, { why: 'restore', target: 'hq', restoring: backup.takenAt, scheduled: entry().change.id })
    changeLock(m.ctx, id, (l) => { Object.assign(l, { backup, stage: 'changing', undone: 'The power went.' }) })
    now('half')
    await tickScheduled(m.ctx)
    expect([site(), readLock(m.ctx), entry().change.state]).toEqual(['Tuesday', null, 'rolledBack'])
    expect(entry().notice!.reason).toContain('did not complete, and was put back as it was: Not restored. The power went.')
  })

  it('cut short before it changed anything is done', async () => {
    await schedule()
    await stillRunning()
    lock(m.ctx, { why: 'restore', target: 'hq', restoring: 'then', scheduled: entry().change.id })
    await tickScheduled(m.ctx)
    expect([site(), readLock(m.ctx), entry().change.state]).toEqual(['Monday', null, 'done'])
  })
})

describe('a scheduled upgrade', () => {
  it('that ended as the host service started again is told as done, not as failed because HQ has that version', async () => {
    await scheduleChange(m.ctx, { op: 'upgrade', target: 'hq', version: '0.2.1' }, later(), { kind: 'machineAdmin' })
    await m.ctx.sleep(HOUR)
    const at = { ...entry().change }
    const { id } = lock(m.ctx, { why: 'upgrade', target: 'hq', from: '0.2.0', to: '0.2.1', scheduled: at.id })
    changeLock(m.ctx, id, (l) => { l.went = 'ahead' })
    await stillRunning()
    await endLock(m.ctx, id, (_, work) => work())
    await tickScheduled(m.ctx)
    expect(entry().change.state).toBe('done')
  })
})

describe('once it is unlocked', () => {
  it('HQ hears of the end before the backup goes to its location, which may take long', async () => {
    await scheduleChange(m.ctx, { op: 'upgrade', target: 'hq', version: '0.2.1' }, later(), { kind: 'machineAdmin' })
    await m.ctx.sleep(HOUR)
    let told: boolean | undefined
    const find = BackupStore.prototype.find
    const spy = vi.spyOn(BackupStore.prototype, 'find').mockImplementation(function (this: BackupStore, ...a) {
      if (entry().endedAt) told ??= entry().delivered
      return find.apply(this, a)
    })
    await tickScheduled(m.ctx)
    spy.mockRestore()
    expect([entry().change.state, told]).toEqual(['done', true])
  })
})

describe('while HQ is locked', () => {
  it('is told nothing, since one on trial would pass it on and then be put back, and hears it afterwards', async () => {
    const { id } = lock(m.ctx, { why: 'upgrade', target: 'hq', from: '0.2.0', to: '0.2.1' })
    await scheduleChange(m.ctx, { op: 'capacity.set', ceilings: { memoryBytesPerContainer: 2 ** 30, cpusPerContainer: 1, processesPerContainer: 512, containersAtOnce: 1 } }, later(), { kind: 'machineAdmin' })
    await deliverNotices(m.ctx)
    expect(entry().delivered).toBe(false)
    unlock(m.ctx, id)
    await deliverNotices(m.ctx)
    expect(entry().delivered).toBe(true)
  })
})

describe('what a person suspended @SC-842', () => {
  it('is not started again by an upgrade, a fix or a restore', async () => {
    const { id } = (await ask({ op: 'backup.take' })).result.backup
    await ask({ op: 'suspend', target: 'hq' })
    expect((await ask({ op: 'upgrade', target: 'hq', version: '0.2.1' })).refusal.message).toMatch(/^Not upgraded: HQ is suspended, and this would start it again\. Resume it first: .*hq resume/)
    expect((await ask({ op: 'backup.restore', target: 'hq', source: { from: 'machine', backupId: id } })).refusal.message).toMatch(/^Not restored: HQ is suspended/)
    expect(await scheduleFix(m.ctx, ['0.2.1'])).toBeNull()
    expect(m.up.has('agenthix-hq')).toBe(false)
  })
})
