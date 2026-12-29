import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ScheduledChangeNotice } from '@agenthix/core'
import { digestOf, fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { install } from '../../install/install'
import { installed } from '../../service/context'
import { consoleHere } from '../../install/console'
import { BackupStore } from '../../backups/store'
import { takeBackup } from '../../backups/take'
import { listScheduled, scheduleChange, tickScheduled } from '../../scheduled/scheduler'
import { readStore } from '../../scheduled/store'
import { upgrade } from '../upgrade'
import { changeLock, lock, readLock, takeOverUpgradeRecords } from '../../lifecycle/lock'
import { writeProjects } from '../../compose/running'
import { tryAgain } from '../../lifecycle/underLock'
import { readUpgrades, writeUpgrades } from '../settings'
import '../operations'
import { KERNEL_STEP } from '../../install/landlock'

const REGISTRY = 'ghcr.io/solution84-com'
const tagged = (part: string, v: string) => `${REGISTRY}/agenthix-${part}:${v}`
const pinned = (part: string, v: string) => `${REGISTRY}/agenthix-${part}@${digestOf(tagged(part, v))}`

let m: FakeMachine

const composeOf = (target: 'hq' | 'site') => fs.readFileSync(m.ctx.state.path(target, 'compose.json'), 'utf8')
/** What an upgrade to `version` wrote before it was cut short. */
async function written(version: string): Promise<void> {
  const { hq, site } = installed(m.ctx)
  const to = (images: object | undefined) => JSON.parse(JSON.stringify(images).replace(/agenthix-([a-z-]+)@sha256:[0-9a-f]+/g, (_, part) => pinned(part, version).split('/').pop()!))
  await writeProjects(m.ctx, { ...hq!.settings, version, images: to(hq!.settings.images) }, { ...site!.settings, version, images: to(site!.settings.images) }, { state: '/home/sam/.agenthix' }, { door: 'trial' })
}

const actions = () => m.calls.filter(c => c[0] === 'compose' || c[0] === 'pull').map(c => (c[0] === 'pull' ? 'pull' : c.includes('stop') ? 'stop' : c.includes('up') ? 'up' : 'compose'))

beforeEach(async () => {
  m = fakeMachine()
  await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
  m.hq['scheduled-change'] = { ok: true, text: 'Taken.' }
  m.calls.length = 0
  m.checked.length = 0
})
afterEach(() => m.cleanup())

describe('an upgrade of HQ and its site @SC-835 @SC-2677', () => {
  it('refuses an unsigned new image before anything stops, is fetched or is backed up', async () => {
    m.signatures.set(tagged('hq-web', '0.2.1'), { kind: 'unsigned' })
    await expect(upgrade(m.ctx, 'hq', '0.2.1', () => {})).rejects.toThrow('carries no signature')
    expect(actions()).toEqual([])
    expect(installed(m.ctx).hq!.settings.version).toBe('0.2.0')
    expect(composeOf('hq')).toContain(pinned('hq-server', '0.2.0'))
    expect(await new BackupStore(m.ctx.state).list()).toEqual([])
    expect(readLock(m.ctx)).toBeNull()
  })

  it("is refused before anything is fetched or stops when another program took HQ's port @SC-1244", async () => {
    m.heldPorts.add(7800)
    m.up.delete('agenthix-hq')
    await expect(upgrade(m.ctx, 'hq', '0.2.1', () => {})).rejects.toThrow(
      'Port 7800, for HQ, is held by a program on this machine, not by a container. Free it, or move HQ with agenthix hq address <address>. Nothing was changed.')
    expect(actions()).toEqual([])
    expect(m.checked).toEqual([])
  })

  it('checks, fetches, stops, backs up, then switches to the new pinned images and checks they are healthy', async () => {
    const steps: string[] = []
    const outcome = await upgrade(m.ctx, 'hq', '0.2.1', p => { if (p.event === 'step') steps.push(p.step) })
    expect(outcome).toEqual({ version: '0.2.1', rolledBack: false })
    expect(steps).toEqual([
      'Checking the images are signed by Agenthix', 'Pulling HQ 0.2.1 and its site', KERNEL_STEP, 'Stopping HQ and its site',
      'Taking a sealed backup and checking it', 'Starting 0.2.1 to check it, with nobody let in', 'Health check', 'Starting HQ and its site', 'Letting people in',
    ])
    expect(m.checked.map(c => c[0])).toEqual(['hq-server', 'hq-web', 'relay', 'site-server', 'agent', 'executor', 'console'].map(p => tagged(p, '0.2.1')))
    const order = actions()
    expect(order.indexOf('stop')).toBeGreaterThan(order.lastIndexOf('pull'))
    const here = installed(m.ctx)
    expect(here.hq!.settings).toMatchObject({ version: '0.2.1', images: { 'hq-server': pinned('hq-server', '0.2.1'), 'hq-web': pinned('hq-web', '0.2.1') } })
    expect(here.site!.settings).toMatchObject({ version: '0.2.1', images: { 'site-server': pinned('site-server', '0.2.1'), agent: pinned('agent', '0.2.1'), executor: pinned('executor', '0.2.1') } })
    expect(JSON.parse(composeOf('site')).services.site.environment.EXECUTOR_IMAGE).toBe(pinned('executor', '0.2.1'))
    expect(composeOf('site')).toContain(pinned('agent', '0.2.1'))
    const backups = await new BackupStore(m.ctx.state).list()
    expect(backups).toHaveLength(1)
    expect(backups[0].header.version).toBe('0.2.0')
    expect(backups[0].header.kind).toBe('beforeUpgrade')
    expect(backups[0].name).toMatch(/-upgrade-[0-9a-f]{8}\.sealed$/)
    expect(readLock(m.ctx)).toBeNull()
  })

  it('moves the Fleet Console beside HQ to the same version, once HQ passes its health check (#294) @SC-2170', async () => {
    expect(consoleHere(m.ctx)!.settings).toMatchObject({ version: '0.2.0', onHqMachine: true })
    expect(await upgrade(m.ctx, 'hq', '0.2.1', () => {})).toEqual({ version: '0.2.1', rolledBack: false })
    expect(consoleHere(m.ctx)!.settings).toMatchObject({ version: '0.2.1', images: { console: pinned('console', '0.2.1') } })
    expect(fs.readFileSync(m.ctx.state.path('console', 'compose.json'), 'utf8')).toContain(pinned('console', '0.2.1'))
  })

  it('leaves the Fleet Console on its version when HQ is rolled back (#294) @SC-2170', async () => {
    m.broken.add('0.2.1')
    expect((await upgrade(m.ctx, 'hq', '0.2.1', () => {})).rolledBack).toBe(true)
    expect(consoleHere(m.ctx)!.settings).toMatchObject({ version: '0.2.0', images: { console: pinned('console', '0.2.0') } })
  })

  it('stops the agents too, so that none writes past the backup, and never as orphans of the site @SC-1156', async () => {
    m.agentContainers.push('agenthix-agent-1')
    expect(await upgrade(m.ctx, 'hq', '0.2.1', () => {})).toEqual({ version: '0.2.1', rolledBack: false })
    expect(m.agentContainers).toEqual([])
    const site = JSON.parse(composeOf('site'))
    expect(site.name).toBe('agenthix-site')
    expect(site.services.site.environment.HOST_NAMESPACE).toBe('agenthix')
  })

  it('checks the new version with nobody let in and nothing sent, then starts it closed, then open', async () => {
    const seen: unknown[] = []
    const up = m.ctx.docker.composeUp.bind(m.ctx.docker)
    m.ctx.docker.composeUp = async (project, file) => {
      const { services } = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (project === 'agenthix-hq') seen.push([services['hq-server'].environment.UPGRADE_TRIAL, !!services['hq-web'].ports, readLock(m.ctx)?.stage])
      return up(project, file)
    }
    await upgrade(m.ctx, 'hq', '0.2.1', () => {})
    expect(seen).toEqual([['true', false, 'trial'], [undefined, false, 'start'], [undefined, true, 'start']])
  })

  it('rolls back to the previous images and the backup when HQ does not come up healthy, and says so', async () => {
    m.backups.databases.set('agenthix_hq', Buffer.from('rows at 0.2.0'))
    const status = m.ctx.hqControl.status.bind(m.ctx.hqControl)
    m.ctx.hqControl.status = async () => {
      if (!composeOf('hq').includes(pinned('hq-server', '0.2.1'))) return status()
      // The new version changes its database as it starts, then never answers.
      m.backups.databases.set('agenthix_hq', Buffer.from('migrated by 0.2.1'))
      return null
    }
    const outcome = await upgrade(m.ctx, 'hq', '0.2.1', () => {})
    expect(outcome.rolledBack).toBe(true)
    expect(outcome.version).toBe('0.2.0')
    expect(outcome.rolledBack && outcome.reason).toMatch(/^HQ did not pass its health check: hq-server did not answer within 1 minute\. The host service restored the backup from \d\d:\d\d, and HQ is on 0\.2\.0 again\.$/)
    expect(m.backups.databases.get('agenthix_hq')!.toString()).toBe('rows at 0.2.0')
    expect(installed(m.ctx).hq!.settings).toMatchObject({ version: '0.2.0', images: { 'hq-server': pinned('hq-server', '0.2.0') } })
    expect(composeOf('hq')).toContain(pinned('hq-web', '0.2.0'))
    expect(composeOf('site')).toContain(pinned('site-server', '0.2.0'))
    expect(m.up.has('agenthix-hq') && m.up.has('agenthix-site')).toBe(true)
    expect(readLock(m.ctx)).toBeNull()
    expect(readUpgrades(m.ctx.state).rolledBack).toEqual(['hq@0.2.1'])
  })

  it('rolls back when HQ answers but its site does not connect', async () => {
    const connected = m.siteReport.value
    m.siteReport.value = { type: 'status', status: { hq: { connected: false } } }
    const restore = m.ctx.backupIO.restoreDatabase
    m.ctx.backupIO.restoreDatabase = async (...a) => { m.siteReport.value = connected; return restore(...a) }
    const outcome = await upgrade(m.ctx, 'hq', '0.2.1', () => {})
    expect(outcome.rolledBack && outcome.reason).toContain('the site hq-box did not connect to HQ within 1 minute')
  })

  it.each([
    ['cannot be taken', () => { m.backups.failDump.add('agenthix_hq') }],
    ['cannot be read back', () => { const bytes = BackupStore.prototype.bytes; vi.spyOn(BackupStore.prototype, 'bytes').mockImplementation(function (this: BackupStore, name: string) { fs.truncateSync(this.path(name), fs.statSync(this.path(name)).size - 20); return bytes.call(this, name) }) }],
  ])('changes nothing and starts what was there when the backup %s', async (_, breakIt) => {
    breakIt()
    await expect(upgrade(m.ctx, 'hq', '0.2.1', () => {})).rejects.toThrow(/^Not upgraded: .* Nothing was changed\. HQ and its site are started again as before\.$/)
    vi.restoreAllMocks()
    expect(installed(m.ctx).hq!.settings.version).toBe('0.2.0')
    expect(composeOf('hq')).toContain(pinned('hq-server', '0.2.0'))
    expect(m.up.has('agenthix-hq')).toBe(true)
    expect(readLock(m.ctx)).toBeNull()
    expect(await new BackupStore(m.ctx.state).list()).toEqual([])
  })

  it('goes forward only, and not past the host service’s own version', async () => {
    await expect(upgrade(m.ctx, 'hq', '0.2.0', () => {})).rejects.toThrow('HQ is already on 0.2.0. Nothing was changed.')
    await expect(upgrade(m.ctx, 'hq', '0.1.9', () => {})).rejects.toThrow('An upgrade only goes forward')
    await expect(upgrade(m.ctx, 'hq', '0.3.0', () => {})).rejects.toThrow('HQ 0.3.0 needs the host service 0.3 first; this one is 0.2.0.')
    expect(m.checked).toEqual([])
  })

  it('takes the site no further than the HQ it carries', async () => {
    await expect(upgrade(m.ctx, 'site', '0.2.1', () => {})).rejects.toThrow('This site carries HQ, which is on 0.2.0')
  })

  it('does not upgrade a development build', async () => {
    m.ctx.machine.hostServiceVersion = 'dev'
    await expect(upgrade(m.ctx, 'hq', '0.2.1', () => {})).rejects.toThrow('development build')
  })
})

describe('an upgrade a restart cut short @SC-835 @SC-2677', () => {
  const change = { why: 'upgrade', target: 'hq', from: '0.2.0', to: '0.2.1' } as const
  async function cutShort(stage: 'trial' | 'changing'): Promise<void> {
    const backup = await takeBackup(m.ctx, 'beforeUpgrade')
    changeLock(m.ctx, lock(m.ctx, change).id, (l) => { l.backup = backup; l.stage = stage })
  }

  it('is finished when HQ and its site come up as the new version', async () => {
    await cutShort('trial')
    await written('0.2.1')
    await tryAgain(m.ctx, 'hq')
    expect(readUpgrades(m.ctx.state).last).toMatchObject({ to: '0.2.1', rolledBack: false })
    expect(readLock(m.ctx)).toBeNull()
  })

  it.each(['trial', 'changing'] as const)('is put back when it does not, or was being put back (%s)', async (stage) => {
    m.backups.databases.set('agenthix_hq', Buffer.from('rows at 0.2.0'))
    await cutShort(stage)
    m.backups.databases.set('agenthix_hq', Buffer.from('migrated by 0.2.1'))
    await written('0.2.1')
    m.broken.add('0.2.1')
    await tryAgain(m.ctx, 'hq')
    expect(m.backups.databases.get('agenthix_hq')!.toString()).toBe('rows at 0.2.0')
    expect(readUpgrades(m.ctx.state).last).toMatchObject({ to: '0.2.1', rolledBack: true })
    expect(installed(m.ctx).hq!.settings.version).toBe('0.2.0')
  })

  it('ends one that an earlier host service left, whose record it takes over', async () => {
    const backup = await takeBackup(m.ctx, 'now')
    const before = installed(m.ctx)
    writeUpgrades(m.ctx.state, (s) => {
      s.underWay = { target: 'hq', to: '0.2.1', from: '0.2.0', hq: before.hq!.settings, site: before.site!.settings, backupId: backup.id, backupTakenAt: backup.takenAt }
    })
    takeOverUpgradeRecords(m.ctx)
    m.broken.add('0.2.1')
    await tryAgain(m.ctx, 'hq')
    expect(readUpgrades(m.ctx.state)).toMatchObject({ underWay: null, last: { to: '0.2.1', rolledBack: true } })
  })

  it('is locked before anything stops', async () => {
    const seen: unknown[] = []
    const stop = m.ctx.docker.stopSite.bind(m.ctx.docker)
    m.ctx.docker.stopSite = async (...a) => { seen.push(readLock(m.ctx)); return stop(...a) }
    await upgrade(m.ctx, 'hq', '0.2.1', () => {})
    expect(seen[0]).toMatchObject({ target: 'hq', from: '0.2.0', to: '0.2.1', stage: 'start', backup: null })
  })

  it('starts HQ and its site again when it had only stopped them', async () => {
    lock(m.ctx, change)
    m.up.clear()
    await tryAgain(m.ctx, 'hq')
    expect(m.up.has('agenthix-hq') && m.up.has('agenthix-site')).toBe(true)
    expect(readUpgrades(m.ctx.state)).toMatchObject({ rolledBack: [], last: { rolledBack: true, reason: 'The upgrade to 0.2.1 stopped before anything was changed, so HQ and its site are started again on 0.2.0.' } })
    expect(installed(m.ctx).hq!.settings.version).toBe('0.2.0')
  })
})

describe('a scheduled upgrade @SC-839', () => {
  const MIN = 60_000
  const inMinutes = (n: number) => new Date(m.ctx.now().getTime() + n * MIN).toISOString()
  const sent = () => m.calls.filter(c => c[0] === 'exec' && c.includes('scheduled-change')).map(c => JSON.parse(c[c.length - 1]) as ScheduledChangeNotice)

  it('is a scheduled change HQ hears of, named with its version, and runs at its time', async () => {
    const change = await scheduleChange(m.ctx, { op: 'upgrade', target: 'hq', version: '0.2.1' }, inMinutes(60), { kind: 'machineAdmin' })
    expect(change).toMatchObject({ kind: 'upgrade', target: 'hq', detail: '0.2.1', expectedMinutes: 20 })
    await m.ctx.sleep(60 * MIN)
    await tickScheduled(m.ctx)
    expect(installed(m.ctx).hq!.settings.version).toBe('0.2.1')
    expect(listScheduled(m.ctx)).toEqual([])
    expect(sent().map(n => n.update)).toContain('completed')
  })

  it('is refused when it is scheduled, in words, when it could not run', async () => {
    await expect(scheduleChange(m.ctx, { op: 'upgrade', target: 'hq', version: '0.2.0' }, inMinutes(60), { kind: 'machineAdmin' }))
      .rejects.toThrow('already on 0.2.0')
  })

  it('runs again after a restart cut it short, however long the host service was down', async () => {
    await scheduleChange(m.ctx, { op: 'upgrade', target: 'hq', version: '0.2.1' }, inMinutes(60), { kind: 'machineAdmin' })
    await m.ctx.sleep(60 * MIN)
    // As a restart leaves it: the change still running, and what runs here locked and stopped.
    lock(m.ctx, { why: 'upgrade', target: 'hq', from: '0.2.0', to: '0.2.1' })
    const store = readStore(m.ctx.state)
    store.entries[0].change.state = 'running'
    m.ctx.state.writeJson(['scheduled.json'], store)
    m.up.clear()
    await m.ctx.sleep(3 * 60 * MIN)
    await tickScheduled(m.ctx)
    expect(readStore(m.ctx.state).entries[0].change.state).toBe('done')
    expect(installed(m.ctx).hq!.settings.version).toBe('0.2.1')
    expect(m.up.has('agenthix-hq')).toBe(true)
  })

  it('tells HQ it failed and was rolled back, with why', async () => {
    await scheduleChange(m.ctx, { op: 'upgrade', target: 'hq', version: '0.2.1' }, inMinutes(60), { kind: 'machineAdmin' })
    m.broken.add('0.2.1')
    await m.ctx.sleep(60 * MIN)
    await tickScheduled(m.ctx)
    const entry = readStore(m.ctx.state).entries[0]
    expect(entry.change.state).toBe('rolledBack')
    expect(entry.notice?.reason).toMatch(/^The upgrade of HQ did not complete, and was put back as it was: HQ did not pass its health check: hq-server did not answer/)
    expect(installed(m.ctx).hq!.settings.version).toBe('0.2.0')
  })

  it('does not say it was put back as it was when putting it back failed too', async () => {
    await scheduleChange(m.ctx, { op: 'upgrade', target: 'hq', version: '0.2.1' }, inMinutes(60), { kind: 'machineAdmin' })
    m.broken.add('0.2.1')
    m.ctx.backupIO.restoreDatabase = async () => { throw new Error('the database would not take the rows') }
    await m.ctx.sleep(60 * MIN)
    await tickScheduled(m.ctx)
    const reason = readStore(m.ctx.state).entries[0].notice?.reason
    expect(reason).toContain('Going back to the backup taken before the upgrade to 0.2.1 failed: the database would not take the rows')
    expect(reason).not.toContain('was put back as it was')
  })
})
