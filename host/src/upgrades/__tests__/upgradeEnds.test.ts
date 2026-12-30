import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { digestOf, fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { install } from '../../install/install'
import { installed } from '../../service/context'
import { scheduleChange, tickScheduled } from '../../scheduled/scheduler'
import { readStore } from '../../scheduled/store'
import { upgrade } from '../upgrade'
import { machineLock, readLock } from '../../lifecycle/lock'
import { ownerHandler } from '../../owner/dispatch'
import { readUpgrades } from '../settings'
import { statusText, type StatusWithBackups } from '../../cli/statusText'
import { scheduledText } from '../../cli/scheduled'
import { EndedPartway } from '../../scheduled/endedPartway'
import '../operations'

const REGISTRY = 'ghcr.io/solution84-com'
const tagged = (part: string, v: string) => `${REGISTRY}/agenthix-${part}:${v}`
const pinned = (part: string, v: string) => `${REGISTRY}/agenthix-${part}@${digestOf(tagged(part, v))}`
const MIN = 60_000

let m: FakeMachine
let log: string[]

const composeOf = (target: 'hq' | 'site') => fs.readFileSync(m.ctx.state.path(target, 'compose.json'), 'utf8')

/** Compose refusing to bring up any project that runs `version`, in Docker's own words. */
function composeRefuses(version: string): void {
  const up = m.ctx.docker.composeUp.bind(m.ctx.docker)
  m.ctx.docker.composeUp = async (project, file) => {
    const text = fs.readFileSync(file, 'utf8')
    if (text.includes(pinned('hq-server', version)) || text.includes(pinned('site-server', version))) {
      throw new Error(`docker compose -p ${project} failed: network agenthix-hq-link declared as external, but could not be found.`)
    }
    return up(project, file)
  }
}

beforeEach(async () => {
  m = fakeMachine()
  log = []
  m.ctx.log = line => log.push(line)
  await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
  m.hq['scheduled-change'] = { ok: true, text: 'Taken.' }
  m.calls.length = 0
})
afterEach(() => m.cleanup())

describe('an upgrade whose new version could not be started', () => {
  it('keeps compose’s words as the reason, runs no health check, and goes straight to the put-back', async () => {
    composeRefuses('0.2.1')
    const steps: string[] = []
    const outcome = await upgrade(m.ctx, 'hq', '0.2.1', p => { if (p.event === 'step') steps.push(p.step) })
    expect(steps).not.toContain('Health check')
    expect(steps.some(l => /^Going back to the backup from \d\d:\d\d$/.test(l))).toBe(true)
    expect(outcome.rolledBack && outcome.reason).toMatch(/^HQ could not be started on 0\.2\.1: docker compose -p agenthix-hq failed: network agenthix-hq-link declared as external, but could not be found\. The host service restored the backup/)
    expect(readUpgrades(m.ctx.state).last?.reason).toContain('declared as external, but could not be found')
    expect(log).toContain('Upgrade of HQ to 0.2.1: Starting 0.2.1 to check it, with nobody let in: failed: docker compose -p agenthix-hq failed: network agenthix-hq-link declared as external, but could not be found.')
    expect(log.some(l => l.startsWith('Rolled back. HQ could not be started on 0.2.1'))).toBe(true)
    expect(installed(m.ctx).hq!.settings.version).toBe('0.2.0')
  })
})

describe('an upgrade checked against what it started', () => {
  it('fails its health check when the site still runs the old version, even with HQ answering as the new one', async () => {
    m.containerEnvs.set('agenthix-site-server', ['APP_VERSION=0.2.0'])
    const outcome = await upgrade(m.ctx, 'hq', '0.2.1', () => {})
    expect(outcome.rolledBack && outcome.reason).toContain('the site hq-box did not start as 0.2.1 within 1 minute')
  })
})

describe('an upgrade whose health check fails and whose going back fails too @SC-2677', () => {
  const site = () => m.backups.databases.get('agenthix_site')?.toString()
  let mend: () => void
  beforeEach(() => {
    const restoreDatabase = m.ctx.backupIO.restoreDatabase
    mend = () => { m.ctx.backupIO.restoreDatabase = restoreDatabase }
    m.backups.databases.set('agenthix_site', Buffer.from('before the upgrade'))
    m.broken.add('0.2.1')
    m.ctx.backupIO.restoreDatabase = async () => { throw new Error('the database would not take the rows') }
  })

  it('stays locked, says both reasons, and goes back at the next try', async () => {
    const err = await upgrade(m.ctx, 'hq', '0.2.1', () => {}).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(EndedPartway)
    expect((err as Error).message).toMatch(/^HQ did not pass its health check: hq-server did not answer within 1 minute\. Going back to the backup taken before the upgrade to 0\.2\.1 failed: the database would not take the rows\. HQ and its site stay locked, so that nothing is lost\. The host service tries again at \d\d:\d\d\. To try now: agenthix hq unlock$/)
    expect(readLock(m.ctx)).toMatchObject({ to: '0.2.1', from: '0.2.0', stage: 'changing' })
    expect(log).toContain('Upgrade of HQ to 0.2.1: Health check: fails: hq-server did not answer within 1 minute.')

    mend()
    m.backups.databases.set('agenthix_site', Buffer.from('half put back'))
    expect(await ownerHandler(m.ctx)({ op: 'unlock', target: 'hq' }, () => {})).toMatchObject({ ok: true })
    expect(site()).toBe('before the upgrade')
    expect(readLock(m.ctx)).toBeNull()
    expect(readUpgrades(m.ctx.state)).toMatchObject({ rolledBack: ['hq@0.2.1'], last: { rolledBack: true } })
  })

  it('scheduled: ends the change, and status and scheduled say it is locked, why, and what to run', async () => {
    await scheduleChange(m.ctx, { op: 'upgrade', target: 'hq', version: '0.2.1' }, new Date(m.ctx.now().getTime() + 60 * MIN).toISOString(), { kind: 'machineAdmin' })
    await m.ctx.sleep(60 * MIN)
    await tickScheduled(m.ctx)
    expect(readStore(m.ctx.state).entries[0].notice?.reason).toContain('failed: the database would not take the rows')

    const { result } = await ownerHandler(m.ctx)({ op: 'machine.status' }, () => {}) as { result: StatusWithBackups }
    const text = statusText(result, m.ctx.now()).replace(/\s+/g, ' ')
    expect(text).toContain('HQ and its site locked since')
    expect(text).toContain('Why the upgrade to 0.2.1 has not ended. HQ did not pass its health check')
    expect(text).toContain('Try now agenthix hq unlock')
    expect(text).toContain('agenthix hq restore lists those on this machine, first the one taken before it')
    expect(text).not.toContain('agenthix install')
    const listed = scheduledText([], 'hq-box', m.ctx.now(), machineLock(m.ctx)).replace(/\s+/g, ' ')
    expect(listed).toContain('HQ and its site locked since')
    expect(listed).toContain('Nothing else is scheduled on hq-box.')
  })
})

describe('an upgrade that cannot write what it would start, or go back to', () => {
  it('is refused before anything is checked, stops or is backed up, when the installation record lacks HQ’s port', async () => {
    const file = m.ctx.state.path('installation.json')
    const record = JSON.parse(fs.readFileSync(file, 'utf8')) as { ports: { hq: number | null } }
    record.ports.hq = null
    fs.writeFileSync(file, JSON.stringify(record))
    m.checked.length = 0
    await expect(upgrade(m.ctx, 'hq', '0.2.1', () => {})).rejects.toThrow(
      "Not upgraded: this installation's record (installation.json) does not hold HQ's published port, which the host service needs to write HQ's and its site's services. It was installed by an older host service. To record it, run install again, which changes nothing that is set: agenthix install --address https://hq.acme.example Then upgrade. Nothing was changed.")
    expect(m.calls.filter(c => c[0] === 'compose' || c[0] === 'pull')).toEqual([])
    expect(m.checked).toEqual([])
    expect(readLock(m.ctx)).toBeNull()
  })
})

describe("the new version's compose projects", () => {
  it('need nothing outside them but what HQ’s own project makes and the host service’s figures volume', async () => {
    await upgrade(m.ctx, 'hq', '0.2.1', () => {})
    type Project = { networks?: Record<string, { name: string; external?: boolean }>; volumes?: Record<string, { name: string; external?: boolean }> }
    const hq = JSON.parse(composeOf('hq')) as Project
    const site = JSON.parse(composeOf('site')) as Project
    const made = Object.values(hq.networks ?? {}).filter(n => !n.external).map(n => n.name)
    const external = [...Object.values(site.networks ?? {}), ...Object.values(hq.networks ?? {})].filter(n => n.external).map(n => n.name)
    expect(external.every(n => made.includes(n))).toBe(true)
    const externalVolumes = [...Object.values(site.volumes ?? {}), ...Object.values(hq.volumes ?? {})].filter(v => v.external).map(v => v.name)
    expect(externalVolumes).toEqual([m.ctx.names.hostFiguresVolume])
  })
})

describe('a version published before the relay', () => {
  it('is installed without a relay image, and an upgrade from it that fails is put back without one', async () => {
    m.cleanup()
    m = fakeMachine()
    m.ctx.machine.hostServiceVersion = '0.1.0-alpha.3'
    await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
    expect(m.checked.map(c => c[0])).not.toContain(tagged('relay', '0.1.0-alpha.3'))
    expect(JSON.parse(composeOf('hq')).services).not.toHaveProperty('relay')

    m.ctx.machine.hostServiceVersion = '0.1.0-alpha.4'
    m.hq['scheduled-change'] = { ok: true, text: 'Taken.' }
    m.broken.add('0.1.0-alpha.4')
    const outcome = await upgrade(m.ctx, 'hq', '0.1.0-alpha.4', () => {})
    expect(outcome).toMatchObject({ version: '0.1.0-alpha.3', rolledBack: true })
    expect(m.checked.map(c => c[0])).toContain(tagged('relay', '0.1.0-alpha.4'))
    const back = JSON.parse(composeOf('hq')) as { services: Record<string, { image: string }> }
    expect(Object.keys(back.services)).toEqual(['hq-db', 'hq-server', 'hq-web'])
    expect(back.services['hq-server'].image).toBe(pinned('hq-server', '0.1.0-alpha.3'))
    expect(m.up.has('agenthix-hq') && m.up.has('agenthix-site')).toBe(true)
  })
})
