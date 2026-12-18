/**
 * A line installed fresh, never upgraded into (`installFresh.ts`): 0.2, whose release keeps a place's files in a new
 * shape that nothing moves from 0.1's, and drops task attachments with their rows. An upgrade from before it is refused
 * in words before anything changes — on the command line, from the Fleet Console, and when the host service a 0.1
 * installation switched to 0.2 runs the upgrade the 0.1 host service scheduled.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { install } from '../../install/install'
import { installed } from '../../service/context'
import { ownerHandler } from '../../owner/dispatch'
import { listScheduled, scheduleChange, tickScheduled } from '../../scheduled/scheduler'
import { readStore, withStore } from '../../scheduled/store'
import { BackupStore } from '../../backups/store'
import { parseCommand } from '../../cli/commands'
import { runCommand, type Io, type Send } from '../../cli/run'
import { freshLineCrossed } from '../installFresh'
import { checkUpgrade } from '../rules'
import { upgrade } from '../upgrade'
import { upgradesStatus } from '../status'
import { writeUpgrades } from '../settings'
import '../operations'

describe('which upgrades cross a line installed fresh @SC-2546', () => {
  it('names 0.2 for any upgrade from before it to it or past it, pre-releases included', () => {
    expect(freshLineCrossed('0.1.0', '0.2.0')).toBe('0.2')
    expect(freshLineCrossed('0.1.3', '0.2.5')).toBe('0.2')
    expect(freshLineCrossed('0.1.0', '0.3.0')).toBe('0.2')
    expect(freshLineCrossed('0.1.0', '0.2.0-rc.1')).toBe('0.2')
    expect(freshLineCrossed('0.1.0-alpha.6', '0.2.0')).toBe('0.2')
  })

  it('names none within a line, nor from a version already on or past it', () => {
    expect(freshLineCrossed('0.1.0', '0.1.1')).toBeNull()
    expect(freshLineCrossed('0.2.0-rc.1', '0.2.0')).toBeNull()
    expect(freshLineCrossed('0.2.0', '0.2.1')).toBeNull()
    expect(freshLineCrossed('0.2.1', '0.3.0')).toBeNull()
  })
})

let m: FakeMachine
let out: string
let err: string

const io: Io = {
  out: t => { out += `${t}\n` },
  write: t => { out += t },
  err: t => { err += `${t}\n` },
  ask: async () => 'y',
}
const send: Send = (request, onProgress) => ownerHandler(m.ctx)(request, onProgress) as Promise<Record<string, unknown>>
const cli = (...argv: string[]) => runCommand(parseCommand(argv), send, io, '0.2.0', () => m.ctx.now())
const flat = (s: string) => s.replace(/\s+/g, ' ')
const touched = () => m.calls.filter(c => c[0] === 'compose' || c[0] === 'pull')

const REFUSED = 'HQ is on 0.1.0, and 0.2 is installed fresh, not upgraded to: what 0.1.0 keeps is not carried into it.'
const INSTEAD = "Copy out the files worth keeping (a project's Files, workspaces and task files, and the knowledge pages), " +
  'install 0.2 fresh, and copy them back in by hand; the changelog says how. Nothing was changed.'

function publish(versions: string[]): void {
  for (const part of ['hq-server', 'hq-web', 'relay', 'site-server', 'agent', 'executor', 'host']) m.tags.set(`solution84-com/agenthix-${part}`, versions)
}

/** HQ and its site installed by a host service `version`, which then runs as `host`. */
async function installedAt(version: string, host: string): Promise<void> {
  m.ctx.machine.hostServiceVersion = version
  await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
  m.ctx.machine.hostServiceVersion = host
  m.hq['scheduled-change'] = { ok: true, text: 'Taken.' }
  m.calls.length = 0
  m.checked.length = 0
}

beforeEach(() => {
  m = fakeMachine()
  out = ''
  err = ''
})
afterEach(() => m.cleanup())

describe('an upgrade of a 0.1 installation to 0.2 @SC-2546', () => {
  it('is refused in words by the rules, for HQ and for a site, while 0.2.x to a later 0.2 still passes', async () => {
    await installedAt('0.1.0', '0.2.0')
    expect(() => checkUpgrade(m.ctx, 'hq', '0.2.0')).toThrow(`${REFUSED} ${INSTEAD}`)
    expect(() => checkUpgrade(m.ctx, 'hq', '0.3.0', { hostBehindOk: true })).toThrow(REFUSED)
    expect(() => checkUpgrade(m.ctx, 'site', '0.1.0')).toThrow('already on 0.1.0')
    expect(checkUpgrade(m.ctx, 'hq', '0.1.1')).toBe('0.1.0')

    const fresh = fakeMachine()
    try {
      await install(fresh.ctx, { address: 'https://hq.acme.example' }, () => {})
      expect(checkUpgrade(fresh.ctx, 'hq', '0.2.1')).toBe('0.2.0')
    } finally {
      fresh.cleanup()
    }
  })

  it('is refused before anything is checked, fetched or stopped, when asked of the host service at once', async () => {
    await installedAt('0.1.0', '0.2.0')
    await expect(upgrade(m.ctx, 'hq', '0.2.0', () => {})).rejects.toThrow(REFUSED)
    expect(touched()).toEqual([])
    expect(m.checked).toEqual([])
    expect(await new BackupStore(m.ctx.state).list()).toEqual([])
    expect(installed(m.ctx).hq!.settings.version).toBe('0.1.0')
  })

  it('is refused by agenthix hq upgrade, named or not, and nothing is scheduled', async () => {
    await installedAt('0.1.0', '0.2.0')
    publish(['0.1.0', '0.2.0', '0.2.1'])
    expect(await cli('hq', 'upgrade', '0.2.0', '--yes')).not.toBe(0)
    expect(flat(err)).toContain(REFUSED)
    err = ''
    expect(await cli('hq', 'upgrade', '--yes')).not.toBe(0)
    expect(flat(err)).toContain('HQ is on 0.1.0, and 0.2 is installed fresh')
    expect(listScheduled(m.ctx)).toEqual([])
  })

  it('offers a fix of 0.1 rather than 0.2 when one is published', async () => {
    await installedAt('0.1.0', '0.2.0')
    publish(['0.1.0', '0.1.1', '0.2.0'])
    expect(await cli('hq', 'upgrade', '--yes')).toBe(0)
    expect(listScheduled(m.ctx)[0]).toMatchObject({ kind: 'upgrade', detail: '0.1.1' })
  })

  it('is never offered as ready in status', async () => {
    await installedAt('0.1.0', '0.2.0')
    writeUpgrades(m.ctx.state, s => { s.lastCheck = { at: m.ctx.now().toISOString(), versions: ['0.1.0', '0.2.0', '0.2.1'] } })
    expect(upgradesStatus(m.ctx).ready).toBeNull()
    writeUpgrades(m.ctx.state, s => { s.lastCheck = { at: m.ctx.now().toISOString(), versions: ['0.1.0', '0.1.1', '0.2.0'] } })
    expect(upgradesStatus(m.ctx).ready).toMatchObject({ version: '0.1.1', fix: true })
  })

  it('scheduled by a 0.1 host service, is refused by the 0.2 one it switched to, which changes nothing of HQ and says why', async () => {
    await installedAt('0.1.0', '0.1.0')
    // What a 0.1 host service wrote down: it refuses nothing of the kind, and moves itself to 0.2 when the time comes.
    const at = new Date(m.ctx.now().getTime() + 10 * 60_000).toISOString()
    await scheduleChange(m.ctx, { op: 'upgrade', target: 'hq', version: '0.1.1' }, at, { kind: 'machineAdmin' })
    await withStore(m.ctx.state, file => {
      const e = file.entries[0]
      e.request = { op: 'upgrade', target: 'hq', version: '0.2.0' }
      e.change.detail = '0.2.0'
      e.change.state = 'running'
    })
    m.ctx.machine.hostServiceVersion = '0.2.0'
    await m.ctx.sleep(15 * 60_000)
    await tickScheduled(m.ctx)
    const entry = readStore(m.ctx.state).entries[0]
    expect(entry.change.state).toBe('rolledBack')
    expect(flat(entry.notice!.reason!)).toContain(`${REFUSED} ${INSTEAD}`)
    expect(installed(m.ctx).hq!.settings.version).toBe('0.1.0')
    expect(touched()).toEqual([])
    expect(await new BackupStore(m.ctx.state).list()).toEqual([])
  })
})
