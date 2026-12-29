/** A restore that stops partway: nothing takes what it left for an installation, and it can be run again. */
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { statusText, type StatusWithBackups } from '../../cli/statusText'
import { install } from '../../install/install'
import { ownerHandler } from '../../owner/dispatch'
import { nightlyTick } from '../nightly'
import { clearRestored, restorePartway } from '../partway'

const LOCATION = '/mnt/nas/agenthix'
const askOn = (m: FakeMachine, data: unknown) => ownerHandler(m.ctx)(data, () => {}) as Promise<Record<string, any>>
const statusOf = async (m: FakeMachine) => statusText((await askOn(m, { op: 'machine.status' })).result as StatusWithBackups).replace(/\s+/g, ' ')
/** The next restore of this database fails, as a full disk or a stopped Docker would make it. */
const failOnce = (m: FakeMachine, database: string) => {
  const real = m.ctx.backupIO.restoreDatabase
  m.ctx.backupIO.restoreDatabase = async (container, name, dump) => {
    if (name !== database) return real(container, name, dump)
    m.ctx.backupIO.restoreDatabase = real
    throw new Error('no space left on device')
  }
}

let old: FakeMachine
beforeEach(async () => {
  old = fakeMachine()
  await install(old.ctx, { address: 'https://hq.acme.example' }, () => {})
  old.backups.databases.set('agenthix_hq', Buffer.from('HQ as it was'))
})
afterEach(() => old.cleanup())

describe('onto a machine where nothing runs @SC-2632', () => {
  let fresh: FakeMachine
  let key: string
  let name: string
  const run = () => askOn(fresh, { op: 'restore.run', from: LOCATION, name, key })
  beforeEach(async () => {
    fs.mkdirSync(old.backups.onMachine(LOCATION), { recursive: true })
    const prepared = await askOn(old, { op: 'backup.location', path: LOCATION })
    await askOn(old, { op: 'backup.locationConfirm', pendingId: prepared.result.pendingId })
    key = prepared.result.key
    await askOn(old, { op: 'backup.take' })
    name = fs.readdirSync(old.backups.onMachine(LOCATION))[0]
    fresh = fakeMachine()
    fs.cpSync(old.backups.onMachine('/mnt/nas'), fresh.backups.onMachine('/mnt/nas'), { recursive: true })
  })
  afterEach(() => fresh.cleanup())

  it('one that fails clears away what it wrote, says so, and runs again', async () => {
    failOnce(fresh, 'agenthix_site')
    const failed = await run()
    expect(failed.refusal.message).toMatch(/^The restore stopped partway: no space left on device\. What it had written on .* was cleared away.* run the same restore again\.$/)
    for (const part of ['hq', 'site', 'console', 'secrets.json']) expect(fs.existsSync(fresh.ctx.state.path(part))).toBe(false)
    expect(restorePartway(fresh.ctx)).toBeNull()
    expect(await statusOf(fresh)).toContain('Nothing runs here yet')
    expect(await run()).toMatchObject({ ok: true, result: { hqAddress: 'https://hq.acme.example' } })
    expect(fresh.backups.databases.get('agenthix_hq')?.toString()).toBe('HQ as it was')
    expect(restorePartway(fresh.ctx)).toBeNull()
  })

  it('one cut short is no installation: status, install and the nightly backup say so, and the next restore clears it', async () => {
    // The host service ends in the middle: nothing gets to clear anything.
    failOnce(fresh, 'agenthix_site')
    const down = fresh.ctx.docker.composeDownWithVolumes.bind(fresh.ctx.docker)
    fresh.ctx.docker.composeDownWithVolumes = async () => { throw new Error('Docker does not answer') }
    expect((await run()).refusal.message).toContain('could not all be cleared away (Docker does not answer)')
    fresh.ctx.docker.composeDownWithVolumes = down

    const status = await statusOf(fresh)
    expect(status).toContain('Restore not finished')
    expect(status).toContain('agenthix restore --from <folder or file>')
    expect(status).not.toContain('agenthix install')
    await expect(install(fresh.ctx, { address: 'https://hq.acme.example' }, () => {})).rejects.toThrow(/stopped partway.*Run the restore again first/)
    expect((await askOn(fresh, { op: 'backup.take' })).refusal.message).toContain('stopped partway')
    expect(await nightlyTick(fresh.ctx)).toBe(false)

    expect(await askOn(fresh, { op: 'restore.list', from: LOCATION })).toMatchObject({ ok: true })
    expect(await run()).toMatchObject({ ok: true })
    expect(fresh.up).toEqual(new Set(['agenthix-hq', 'agenthix-site', 'agenthix-console']))
    expect(await statusOf(fresh)).not.toContain('Restore not finished')
  })

  it('a wrong key clears nothing, and what the machine had before comes back', async () => {
    fresh.ctx.state.writeJson(['secrets.json'], { own: 'kept' })
    failOnce(fresh, 'agenthix_hq')
    fresh.ctx.docker.composeDownWithVolumes = async () => { throw new Error('Docker does not answer') }
    await run()
    expect((await askOn(fresh, { op: 'restore.run', from: LOCATION, name, key: '0000-0000-0000-0000-0000-0000' })).ok).toBe(false)
    expect(restorePartway(fresh.ctx)).not.toBeNull()
    fresh.ctx.docker.composeDownWithVolumes = async () => {}
    await clearRestored(fresh.ctx)
    expect(fresh.ctx.state.readJson('secrets.json')).toEqual({ own: 'kept' })
  })
})
