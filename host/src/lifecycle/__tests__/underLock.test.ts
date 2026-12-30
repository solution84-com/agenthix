/** A restore over what runs here, and every way it, or an upgrade before it, can go wrong: there is always a way back. */
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { nightlyTick } from '../../backups/nightly'
import { BackupStore } from '../../backups/store'
import { holding } from '../../backups/take'
import { statusText, type StatusWithBackups } from '../../cli/statusText'
import { install } from '../../install/install'
import { ownerHandler } from '../../owner/dispatch'
import { readUpgrades } from '../../upgrades/settings'
import { changeLock, lock, readLock, unlock } from '../lock'
import { keepEnding, tryAgain } from '../underLock'

const MIN = 60_000
let m: FakeMachine
let monday: string
const ask = (data: unknown) => ownerHandler(m.ctx)(data, () => {}) as Promise<Record<string, any>>
const restore = (backupId = monday) => ask({ op: 'backup.restore', target: 'hq', source: { from: 'machine', backupId } })
const site = () => m.backups.databases.get('agenthix_site')?.toString()
const now = (text: string) => m.backups.databases.set('agenthix_site', Buffer.from(text))
const runs = () => ['agenthix-hq', 'agenthix-site'].every(p => m.up.has(p))
const kinds = async () => (await new BackupStore(m.ctx.state).list()).map(b => b.header.kind).sort()
/** The next `times` restores of a database fail. */
const failing = (times: number) => {
  const real = m.ctx.backupIO.restoreDatabase
  m.ctx.backupIO.restoreDatabase = async (...a) => {
    if (times-- > 0) throw new Error('no space left on device')
    return real(...a)
  }
}

beforeEach(async () => {
  m = fakeMachine()
  await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
  now('Monday')
  monday = (await ask({ op: 'backup.take' })).result.backup.id
  await m.ctx.sleep(MIN)
  now('Tuesday')
})
afterEach(() => m.cleanup())

describe('a restore over what runs here @SC-2632 @SC-2677', () => {
  it('locks, backs up, restores, and lets people in once it runs', async () => {
    expect(await restore()).toMatchObject({ ok: true })
    expect([site(), runs(), readLock(m.ctx)]).toEqual(['Monday', true, null])
    expect(await kinds()).toEqual(['beforeRestore', 'now'])
  })

  it('goes back to how it was when it fails', async () => {
    failing(1)
    expect((await restore()).refusal.message).toMatch(/^Not restored\. The restore stopped partway: no space left on device\. HQ and its site are back as before/)
    expect([site(), runs(), readLock(m.ctx)]).toEqual(['Tuesday', true, null])
  })

  it('changes nothing and starts everything again when it cannot be stopped', async () => {
    const stop = m.ctx.docker.stopSite.bind(m.ctx.docker)
    m.ctx.docker.stopSite = async (...a) => { await stop(...a); throw new Error('Docker does not answer') }
    expect((await restore()).refusal.message).toBe('Not restored: Docker does not answer. Nothing was changed. HQ and its site are started again as before.')
    expect([site(), runs(), readLock(m.ctx)]).toEqual(['Tuesday', true, null])
  })

  it('goes back to how it was when what it restored does not run well', async () => {
    const well = m.hq.status
    m.hq.status = null
    const real = m.ctx.backupIO.restoreDatabase
    let restores = 0
    m.ctx.backupIO.restoreDatabase = async (...a) => {
      // Of the backup taken before it: its programs run well.
      if (a[1] === 'agenthix_site' && ++restores === 2) m.hq.status = well
      return real(...a)
    }
    expect((await restore()).refusal.message).toContain('are back as before')
    expect([site(), runs(), readLock(m.ctx)]).toEqual(['Tuesday', true, null])
  })

  it('keeps people out, and puts nothing more back by itself, when what was here before does not run well either', async () => {
    m.hq.status = null
    expect((await restore()).refusal.message).toContain("HQ was started and doesn't run well: hq-server did not answer")
    expect(site()).toBe('Tuesday')
    expect(readLock(m.ctx)).toMatchObject({ stage: 'start', went: 'back' })
    expect(JSON.parse(fs.readFileSync(m.ctx.state.path('hq', 'compose.json'), 'utf8')).services['hq-web'].ports).toBeUndefined()
  })
})

describe('while it is stuck @SC-2677', () => {
  beforeEach(async () => {
    failing(2)
    await restore()
    expect(readLock(m.ctx)).toMatchObject({ stage: 'changing', problem: expect.stringContaining('no space left on device') })
  })

  it('refuses whatever would start, back up or change what is here, and says so in status', async () => {
    for (const op of [
      { op: 'backup.take' }, { op: 'start', target: 'hq' }, { op: 'stop', target: 'hq' }, { op: 'suspend', target: 'hq' },
      { op: 'machine.install', address: 'https://hq.acme.example' }, { op: 'erase', target: 'hq', confirmAddress: 'https://hq.acme.example' }, { op: 'upgrade', target: 'hq', version: '0.2.1' },
    ]) expect((await ask(op)).refusal?.message, op.op).toContain('locked since')
    expect(await nightlyTick(m.ctx)).toBe(false)
    const text = statusText((await ask({ op: 'machine.status' })).result as StatusWithBackups, m.ctx.now()).replace(/\s+/g, ' ')
    expect(text).toContain('HQ and its site locked since')
    expect(text).not.toContain('agenthix install')
  })

  it('takes a waiting page away that was left when its lock ended', async () => {
    const well = m.ctx.containers.remove.bind(m.ctx.containers)
    changeLock(m.ctx, readLock(m.ctx)!.id, (l) => { l.stage = 'start' })
    unlock(m.ctx, readLock(m.ctx)!.id)
    expect(await m.ctx.containers.inspect(m.ctx.names.waitingContainer)).toBeTruthy()
    let silent = true
    m.ctx.containers.remove = async (...a) => { if (silent) throw new Error('Docker does not answer'); return well(...a) }
    const stop = keepEnding(m.ctx, () => {}, 5)
    try {
      await new Promise(r => setTimeout(r, 30))
      silent = false
      await vi.waitFor(async () => expect(await m.ctx.containers.inspect(m.ctx.names.waitingContainer)).toBeFalsy())
    } finally {
      stop()
    }
  })

  it('goes back by itself as the host service starts, and otherwise at its time', async () => {
    const stop = keepEnding(m.ctx, () => {}, 5)
    try {
      await vi.waitFor(() => expect([readLock(m.ctx), holding()]).toEqual([null, null]))
    } finally {
      stop()
    }
    expect([site(), runs()]).toEqual(['Tuesday', true])
  })

  it('goes back to how it was with hq restore, without a backup of the half', async () => {
    now('half')
    expect(await ask({ op: 'erased.restore', target: 'hq' })).toMatchObject({ ok: true })
    expect([site(), runs(), readLock(m.ctx)]).toEqual(['Tuesday', true, null])
    expect(await kinds()).toEqual(['beforeRestore', 'now'])
  })

  it('takes another backup instead, and goes back to its own when that one fails too', async () => {
    failing(1)
    expect((await restore()).refusal.message).toContain('are back as before')
    expect([site(), readLock(m.ctx)]).toEqual(['Tuesday', null])
    expect(await restore()).toMatchObject({ ok: true })
    expect(site()).toBe('Monday')
  })
})

describe('hq restore while it is stuck @SC-2677', () => {
  it('takes the backup that was chosen, and no other name', async () => {
    failing(2)
    await restore()
    expect((await ask({ op: 'erased.restore', target: 'hq', backupId: 'ffffffff' })).refusal.message).toContain('That backup is not on')
    expect(await ask({ op: 'erased.restore', target: 'hq', backupId: '../../x' })).toMatchObject({ ok: false })
    expect(await ask({ op: 'erased.restore', target: 'hq', backupId: monday })).toMatchObject({ ok: true })
    expect([site(), readLock(m.ctx)]).toEqual(['Monday', null])
  })
})

describe('after an upgrade that stays locked @SC-2632 @SC-2677', () => {
  const stuck = async (stage: 'start' | 'changing') => {
    const backup = (await ask({ op: 'backup.take' })).result.backup
    const { id } = lock(m.ctx, { why: 'upgrade', target: 'hq', from: '0.2.0', to: '0.2.1' })
    changeLock(m.ctx, id, (l) => { Object.assign(l, { backup, stage, went: stage === 'start' ? 'ahead' : undefined, undone: 'It failed.', problem: 'So did going back.', againAt: m.ctx.now().toISOString() }) })
  }

  it.each(['start', 'changing'] as const)('another backup ends it, and it is not applied by itself again (%s)', async (stage) => {
    await stuck(stage)
    expect(await restore()).toMatchObject({ ok: true })
    expect([site(), runs(), readLock(m.ctx)]).toEqual(['Monday', true, null])
    expect(readUpgrades(m.ctx.state)).toMatchObject({ rolledBack: ['hq@0.2.1'], last: { rolledBack: true, reason: expect.stringContaining('was restored instead') } })
    // What was here is backed up first where it is whole.
    expect((await kinds()).includes('beforeRestore')).toBe(stage === 'start')
  })

  it('another backup ends it where what is here cannot be backed up, with its own as the one to go back to', async () => {
    await stuck('start')
    m.backups.failDump.add('agenthix_hq')
    failing(1)
    expect((await restore()).refusal.message).toContain('are back as before')
    expect([site(), readLock(m.ctx)]).toEqual(['Tuesday', null])
  })

  it('K3s is settled first by a restore that took its place too, since a cut may have come while it was stopped', async () => {
    const backup = (await ask({ op: 'backup.take' })).result.backup
    const { id } = lock(m.ctx, { why: 'restore', target: 'hq', restoring: 'then' })
    changeLock(m.ctx, id, l => Object.assign(l, { backup, stage: 'changing' }))
    const did: string[] = []
    m.ctx.state.writeJson(['installation.json'], { ...m.ctx.state.readJson('installation.json') as object, cluster: { machine: 'agenthix-1', address: '10.0.0.1' } })
    m.ctx.machineItself = { script: async (text: string) => { if (text.includes('systemctl start "$service"')) did.push('settled'); return '' } } as never
    await tryAgain(m.ctx, 'hq').catch(() => {})
    expect(did[0]).toBe('settled')
  })

  it('is not replaced without a backup of it once people were let in', async () => {
    await stuck('start')
    changeLock(m.ctx, readLock(m.ctx)!.id, (l) => { l.opened = true })
    m.backups.failDump.add('agenthix_hq')
    expect((await restore()).refusal.message).toMatch(/People may have worked here since the backup from .* Nothing was changed/)
    expect(site()).toBe('Tuesday')
  })

  it.each([false, true])('a person is not kept out where nothing was changed, even if it does not start (Docker answers nothing: %s)', async (silent) => {
    lock(m.ctx, { why: 'upgrade', target: 'hq', from: '0.2.0', to: '0.2.1' })
    m.ctx.docker.composeUp = async () => { throw new Error('no such network') }
    if (silent) m.ctx.containers.inspect = async () => { throw new Error('Docker does not answer') }
    await expect(tryAgain(m.ctx, 'hq')).rejects.toThrow('stay locked')
    expect((await ask({ op: 'unlock', target: 'hq' })).refusal.message).toMatch(/no longer locked, since the upgrade to 0\.2\.1 changed nothing/)
    expect(readLock(m.ctx)).toBeNull()
  })
})
