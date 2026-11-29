import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { install } from '../install'
import { installed } from '../../service/context'
import { upgrade } from '../../upgrades/upgrade'
import { readUpgrades } from '../../upgrades/settings'
import { BackupStore } from '../../backups/store'
import { ownerHandler } from '../../owner/dispatch'
import { engineRefusal } from '../../cli/messages'
import { Refusal } from '../../owner/results'
import { ENGINE_NEEDED, engineApiSufficient } from '../dockerEngine'
import '../../upgrades/operations'

let m: FakeMachine
beforeEach(() => { m = fakeMachine() })
afterEach(() => m.cleanup())

const refusal = (p: Promise<unknown>) => p.then(() => { throw new Error('not refused') }, (e: unknown) => e as Refusal)
const engine = (version: string, apiVersion: string, code = 0) => Object.assign(m.engine, { version, apiVersion, code })
/** What started, stopped or was written to Docker: anything a refusal must not have done. */
const changes = () => m.calls.filter(c => c[0] === 'compose' && !c.includes('ps') && !c.includes('logs'))
const asked = () => m.calls.filter(c => c[0] === 'version' && c.some(a => a.includes('APIVersion'))).length
const askOn = (data: unknown) => ownerHandler(m.ctx)(data, () => {}) as Promise<Record<string, any>>

/** Docker 25 (API 1.44), the last before volume subpaths, and a `docker version` that answers nothing readable. */
const REFUSED: [string, () => void, RegExp][] = [
  ['Docker Engine 25.0.5 (API 1.44)', () => engine('25.0.5', '1.44'), /Docker Engine is 25\.0\.5 \(API 1\.44\), too old for HQ\./],
  ['an engine that does not answer', () => engine('', '', 1), /Docker did not say which Docker Engine this machine runs/],
]

describe("the Docker Engine HQ needs: volume subpath mounts, from API 1.45", () => {
  it('is 26.0, API 1.45, and an API version is compared as numbers', () => {
    expect(ENGINE_NEEDED).toEqual({ version: '26.0', apiVersion: '1.45' })
    for (const v of ['1.45', '1.46', '1.52', '2.0']) expect(engineApiSufficient(v), v).toBe(true)
    for (const v of ['1.44', '1.9', '0.99', '', 'x', '1']) expect(engineApiSufficient(v), v).toBe(false)
  })

  it('is said with what was found, what is needed, that nothing changed, and the fix', () => {
    expect(engineRefusal({ for: 'upgrade', found: { version: '25.0.5', apiVersion: '1.44' }, needed: ENGINE_NEEDED })).toBe(
      "Not upgraded: this machine's Docker Engine is 25.0.5 (API 1.44), too old for HQ. HQ needs Docker Engine 26.0 or later (API 1.45), " +
      "which can mount one folder of a volume on its own: HQ's relay is given only the folders of HQ's storage it serves. " +
      'Nothing was changed. Upgrade Docker Engine on this machine, then run this again.')
    expect(engineRefusal({ for: 'restore', found: null, needed: ENGINE_NEEDED })).toMatch(/^Not restored: Docker did not say/)
  })
})

describe('install refuses on a Docker Engine that cannot start HQ', () => {
  const run = () => install(m.ctx, { address: 'https://hq.acme.example' }, () => {})

  for (const [what, set, says] of REFUSED) {
    it(`on ${what}, before any image is checked or anything is written`, async () => {
      set()
      const e = await refusal(run())
      expect(e).toBeInstanceOf(Refusal)
      expect(e.message).toMatch(/^Agenthix was not installed: /)
      expect(e.message).toMatch(says)
      expect(e.message).toContain('Nothing was changed.')
      expect(m.checked).toEqual([])
      expect(changes()).toEqual([])
      expect(installed(m.ctx).hq).toBeFalsy()
      for (const f of [['hq', 'settings.json'], ['hq', 'compose.json']]) expect(fs.existsSync(m.ctx.state.path(...f))).toBe(false)
    })
  }

  it('goes ahead on Docker Engine 26.0 (API 1.45)', async () => {
    engine('26.0.0', '1.45')
    await expect(run()).resolves.toMatchObject({ siteName: 'hq-box' })
    expect(asked()).toBe(1)
  })
})

describe("an upgrade of HQ refuses on a Docker Engine that cannot start it; the site's is not asked", () => {
  beforeEach(async () => {
    await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
    m.calls.length = 0
  })

  for (const [what, set, says] of REFUSED) {
    it(`of HQ on ${what}: nothing is fetched, stops, is backed up or is started`, async () => {
      set()
      const e = await refusal(upgrade(m.ctx, 'hq', '0.2.1', () => {}))
      expect(e.message).toMatch(/^Not upgraded: /)
      expect(e.message).toMatch(says)
      expect(m.calls.some(c => c[0] === 'pull')).toBe(false)
      expect(changes()).toEqual([])
      expect(installed(m.ctx).hq!.settings.version).toBe('0.2.0')
      expect(readUpgrades(m.ctx.state)).toMatchObject({ underWay: null, stopping: null })
      expect(await new BackupStore(m.ctx.state).list()).toEqual([])
    })
  }

  it('of the site alone, without asking the engine', async () => {
    engine('25.0.5', '1.44')
    await upgrade(m.ctx, 'site', '0.2.1', () => {}).catch(() => {})
    expect(asked()).toBe(0)
  })
})

describe('a restore of HQ refuses on a Docker Engine that cannot start it', () => {
  beforeEach(async () => {
    await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
  })

  for (const [what, set, says] of REFUSED) {
    it(`in place, on ${what}, before what is here is backed up`, async () => {
      const monday = (await askOn({ op: 'backup.take' })).result.backup
      set()
      m.calls.length = 0
      const r = await askOn({ op: 'backup.restore', target: 'hq', source: { from: 'machine', backupId: monday.id } })
      expect(r).toMatchObject({ ok: false, refusal: { message: expect.stringMatching(/^Not restored: /) } })
      expect(r.refusal.message).toMatch(says)
      expect(changes()).toEqual([])
      expect(await new BackupStore(m.ctx.state).list()).toHaveLength(1)
    })
  }
})
