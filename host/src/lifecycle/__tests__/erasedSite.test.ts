/** A site of its own machine, erased and brought back from the bin while HQ still knows it. */
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FakeMachine } from '../../__tests__/fakeMachine'
import { ADDRESS, LOCATION, lostSite, TAKEN_AT, type HqAnswer, type LostSite } from '../../backups/__tests__/lostSite'
import { restorePartway } from '../../backups/partway'
import { setRenewPost } from '../../backups/renewal'
import { readSiteCredential } from '../../install/siteCompose'
import { forgetPin, readPin, writePin } from '../../link/pin'
import { installed } from '../../service/context'
import { binEntries } from '../bin'
import { lifecycleStatus } from '../status'
import { suspended } from '../suspend'

let t: LostSite
let m: FakeMachine
let hq: { answer: HqAnswer; asked: { to: string; body: unknown }[] }
const ask = (data: unknown) => t.askOn(m, data)
const back = () => ask({ op: 'erased.restore', target: 'site' })
const compose = () => fs.readFileSync(m.ctx.state.path('site', 'compose.json'), 'utf8')

beforeEach(async () => {
  t = await lostSite()
  m = t.old
  let clock = Date.parse(TAKEN_AT) + 60_000
  m.ctx.now = () => new Date(clock)
  m.ctx.sleep = async (ms) => { clock += ms }
  writePin(m.ctx.state, { ...readPin(m.ctx.state)!, pinnedAt: '2026-10-01T09:00:00.000Z' })
  hq = { answer: { status: 409, body: { error: 'Refused: this machine was not connected to restore office-server.' } }, asked: [] }
  setRenewPost(m.ctx, async (url, init) => {
    hq.asked.push({ to: url.origin, body: JSON.parse(String(init.body)) })
    const { answer } = hq
    if (answer === 'no answer') throw new Error('connect ECONNREFUSED')
    return { status: answer.status, json: async () => answer.body }
  })
  expect(await ask({ op: 'erase', target: 'site' })).toMatchObject({ ok: true })
  expect(installed(m.ctx).site).toBeNull()
  m.backups.databases.clear()
})
afterEach(() => t.cleanup())

describe('an erased site brought back within 30 days @SC-843', () => {
  it('is the same site, with the credential HQ knows it by, and its data', async () => {
    expect(await back()).toMatchObject({ ok: true, result: { siteName: 'office-server', hqAddress: null } })
    expect(readSiteCredential(m.ctx.state)).toBe(t.backupCredential)
    expect(compose()).toContain(t.backupCredential)
    expect(m.ctx.state.readJson('site', 'settings.json')).toMatchObject({ name: 'office-server', hqUrl: ADDRESS })
    expect(m.backups.databases.get('agenthix_site')?.toString()).toBe('the site rows')
    expect(m.up.has(m.ctx.names.siteProject)).toBe(true)
    expect(binEntries(m.ctx)).toEqual([])
    expect(restorePartway(m.ctx)).toBeNull()
    // HQ was only asked: nothing changed there.
    expect(hq.asked).toEqual([{ to: ADDRESS, body: { check: true } }])
  })

  it('connects to the address HQ has moved to since', async () => {
    writePin(m.ctx.state, { ...readPin(m.ctx.state)!, hqAddress: 'https://new.acme.example' })
    expect(await back()).toMatchObject({ ok: true })
    expect(m.ctx.state.readJson('site', 'settings.json')).toMatchObject({ hqUrl: 'https://new.acme.example' })
  })

  it('comes back while HQ does not answer, or this machine answers to no Fleet Console any more', async () => {
    hq.answer = 'no answer'
    expect(await back()).toMatchObject({ ok: true })
    expect(await ask({ op: 'erase', target: 'site' })).toMatchObject({ ok: true })
    forgetPin(m.ctx.state)
    hq.asked = []
    expect(await back()).toMatchObject({ ok: true })
    expect(hq.asked).toEqual([])
  })

  it('goes to the HQ it had, never to another that this machine was connected to since', async () => {
    writePin(m.ctx.state, { ...readPin(m.ctx.state)!, hqAddress: 'https://other.example', pinnedAt: m.ctx.now().toISOString() })
    expect(await back()).toMatchObject({ ok: true })
    expect(hq.asked).toEqual([])
    expect(m.ctx.state.readJson('site', 'settings.json')).toMatchObject({ hqUrl: ADDRESS })
  })

  it('stays in the bin when HQ no longer knows it, and says what to do instead', async () => {
    hq.answer = { status: 401, body: { error: "HQ does not know the site's credential from this backup." } }
    const r = await back()
    expect(r.refusal.message).toMatch(/^Not restored: HQ no longer knows office-server\. .*Nothing was changed\. A fleet admin adds a site anew, in the Fleet Console\./)
    expect(installed(m.ctx).site).toBeNull()
    const [entry] = binEntries(m.ctx)
    expect(fs.existsSync(m.ctx.state.path('bin', entry!.finalBackup))).toBe(true)
  })

  it('is no installation when it was cut short, and the next try clears that first', async () => {
    const restore = m.ctx.backupIO.restoreDatabase
    m.ctx.backupIO.restoreDatabase = async () => { throw new Error('no space left on device') }
    const down = m.ctx.docker.composeDownWithVolumes
    m.ctx.docker.composeDownWithVolumes = async () => { throw new Error('Docker does not answer') }
    expect((await back()).refusal.message).toContain('could not all be cleared away')
    expect(lifecycleStatus(m.ctx).restorePartway).toEqual({ erased: true, site: true })
    expect((await ask({ op: 'backup.take' })).refusal.message).toContain('agenthix site restore')
    m.ctx.backupIO.restoreDatabase = restore
    m.ctx.docker.composeDownWithVolumes = down
    expect(await back()).toMatchObject({ ok: true })
    expect(m.backups.databases.get('agenthix_site')?.toString()).toBe('the site rows')
  })

  it('is kept, suspended, when it is all back but does not start', async () => {
    const up = m.ctx.docker.composeUp
    m.ctx.docker.composeUp = async () => { throw new Error('the port is taken') }
    expect((await back()).refusal.message).toMatch(/is restored on office-server, but it did not start: the port is taken\. To start it: agenthix site resume/)
    expect(suspended(m.ctx).site).toBeTruthy()
    expect(binEntries(m.ctx)).toEqual([])
    m.ctx.docker.composeUp = up
    expect(await ask({ op: 'resume', target: 'site' })).toMatchObject({ ok: true })
    expect(m.up.has(m.ctx.names.siteProject)).toBe(true)
  })

  it('stays in the bin when it is refused because a site is here', async () => {
    expect(await back()).toMatchObject({ ok: true })
    expect(await ask({ op: 'erase', target: 'site' })).toMatchObject({ ok: true })
    const kept = binEntries(m.ctx)
    m.ctx.state.writeJson(['site', 'settings.json'], { name: 'another', version: '0.2.0', images: {}, hqUrl: ADDRESS, installedAt: TAKEN_AT })
    m.ctx.state.writePrivate(['site', 'compose.json'], '{}')
    expect((await back()).refusal.message).toContain('already runs')
    expect(binEntries(m.ctx)).toEqual(kept)
  })

  it('never comes back from a copy elsewhere without a code', async () => {
    const [name] = fs.readdirSync(m.backups.onMachine(LOCATION))
    const r = await ask({ op: 'restore.run', from: LOCATION, name, key: t.key })
    expect(r.refusal.message).toContain('only with a code from Restore from a backup…')
  })
})
