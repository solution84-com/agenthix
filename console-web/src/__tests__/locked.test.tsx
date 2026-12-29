import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MachineLock } from '@agenthix/core'
import { forgetCsrfToken } from '../api/csrf'
import { restoreSteps } from '../forms/RestoreChange'
import { needsYou } from '../pages/dashboard/dashboardWords'
import type { FleetHost } from '../pages/dashboard/types'
import { describeHost } from '../pages/dashboard/words'
import { hqHealth } from '../pages/hq/hqWords'
import { HqRoute } from '../pages/hq/HqRoute'
import { thingsOf } from '../pages/maintenance/things'
import { lockWords } from '../pages/site/locked'
import { SitePage } from '../pages/site/SitePage'
import { menuHq, menuSites } from '../shell/menu'
import { fakeServer, type Route } from './fakeServer'
import { figures, fleet, host } from './shellFixtures'

/** What the Fleet Console says and offers while an upgrade or a restore keeps a site, or HQ, locked. */
const today = (hour: number, minute = 0) => { const d = new Date(); d.setHours(hour, minute, 0, 0); return d.toISOString() }
const NOW = new Date(today(15))
const GOES_ON: MachineLock = { target: 'site', why: 'upgrade', since: today(14, 2), to: '0.3.1', backupAt: today(14, 2) }
const STUCK: MachineLock = { ...GOES_ON, undone: 'The site did not pass its health check: no answer.', stuck: { why: 'Going back to the backup failed: the disk is full.', againAt: today(15, 20) } }
const WHY = 'The upgrade to 0.3.1 has not ended. The site did not pass its health check: no answer. Going back to the backup failed: the disk is full.'
const DOWN = { version: '0.3.0', state: 'stopped' as const, since: today(14, 2), healthy: false, problem: 'It is not running.' }
const locked = (name: string, lock: MachineLock, over: Partial<FleetHost> = {}) =>
  host(name, { siteName: 'Home', figures: { ...figures([{ target: 'site', ...DOWN }, ...(over.hqMachine ? [{ target: 'hq' as const, ...DOWN }] : [])]), lock }, ...over })
const page = (h: FleetHost, around: object = {}) => ({ [`GET /hosts/${h.fingerprint}`]: { status: 200, body: { host: h, members: [], first: null, ...around } } })
const refusedNow = () => screen.getAllByRole('button').filter(b => b.getAttribute('aria-disabled') === 'true').map(b => b.textContent)

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); sessionStorage.setItem('csrfToken', 'tok') })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); forgetCsrfToken(); sessionStorage.clear(); window.history.pushState({}, '', '/') })

describe('a site that is locked @SC-2612 @SC-2680', () => {
  it('is told plainly while the change goes on: since when, why, and that it ends by itself', () => {
    expect(describeHost(locked('box-1', GOES_ON), NOW)).toMatchObject({ state: 'locked', tone: 'neutral', label: 'Locked', attention: null })
    expect(lockWords(GOES_ON, NOW)).toEqual({
      since: 'Locked since 14:02.', why: 'The upgrade to 0.3.1 is under way.', next: "Its projects can't be used meanwhile. It is unlocked when that has ended.",
    })
    expect(lockWords({ ...GOES_ON, undone: 'It did not start' }, NOW).why).toBe('The upgrade to 0.3.1 is being undone. It did not start.')
    expect(needsYou(fleet([locked('box-1', GOES_ON)]), NOW)).toEqual([])
    expect(menuSites([locked('box-1', GOES_ON)], NOW)[0]).toMatchObject({ dot: 'silent', state: 'Locked' })
  })

  it('needs attention once that can not end by itself, on the dashboard too', () => {
    const [item, ...more] = needsYou(fleet([locked('box-1', STUCK)]), NOW)
    expect(more).toEqual([])
    expect(item).toMatchObject({ title: 'Home — stays locked', text: `Locked since 14:02. ${WHY} Its projects can't be used until it has ended. Put right what is in the way if you can. It tries again by itself at 15:20.` })
    expect(lockWords({ ...STUCK, stuck: { why: 'x', againAt: today(14, 50) } }, NOW).next).toMatch(/if you can\. It tries again by itself\.$/)
    expect(lockWords({ ...STUCK, target: 'hq' }, NOW).next).toMatch(/^Nobody can sign in to HQ until it has ended\./)
  })

  it('refuses what its machine would refuse, with the reason', async () => {
    fakeServer(page(locked('box-1', GOES_ON)))
    render(<SitePage fingerprint={locked('box-1', GOES_ON).fingerprint} />)
    const said = await screen.findByRole('region', { name: 'Locked' })
    expect(within(said).queryByRole('button')).toBeNull()
    expect(refusedNow()).toEqual(['Plan maintenance…', 'Back up now', 'Rename…'])
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }))
    expect(within(await screen.findByRole('dialog')).getByText('The site is locked for the upgrade to 0.3.1. This works again when that has ended.')).toBeTruthy()
  })

  it('is said on the page of its other machines, which can not be taken out meanwhile', async () => {
    const box1 = locked('box-1', STUCK)
    const box2 = host('box-2', { memberOf: box1.fingerprint, membershipId: 'm-2', siteRegistered: false, figures: figures([]) })
    fakeServer(page(box2, { first: { fingerprint: box1.fingerprint, siteName: 'Home', machineName: 'box-1', lock: STUCK } }))
    render(<SitePage fingerprint={box2.fingerprint} />)
    expect((await screen.findByText(/^Its site is locked/)).textContent).toBe("Its site is locked since 14:02. That needs attention on the site's page.")
    expect(refusedNow()).toEqual(['Remove from the site…'])
  })
})

describe('a site that stays locked @SC-2612 @SC-2680', () => {
  const h = locked('box-1', STUCK)
  const command = (result: object): Record<string, Route> => ({ [`POST /hosts/${h.fingerprint}/commands`]: { status: 200, body: { command: { id: 'c', state: 'done', problem: null, result } } } })
  const figuresAsked = { [`GET /hosts/${h.fingerprint}/figures`]: { status: 200, body: {} } }

  it('is tried again from its page, which then reads how it is', async () => {
    let now = h
    const requests = fakeServer({
      ...figuresAsked, ...command({ ok: true, op: 'unlock', result: { state: 'started' } }),
      [`GET /hosts/${h.fingerprint}`]: () => ({ status: 200, body: { host: now, members: [], first: null } }),
    })
    render(<SitePage fingerprint={h.fingerprint} />)
    const its = within(await screen.findByRole('region', { name: 'Locked' }))
    expect(its.getByText(WHY)).toBeTruthy()
    now = host('box-1', { siteName: 'Home' })
    fireEvent.click(its.getByRole('button', { name: 'Try now' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Locked' })).toBeNull())
    expect(requests.filter(r => r.method === 'POST').map(r => r.body)).toEqual([{ request: { op: 'unlock', target: 'site' } }])
    expect(requests.some(r => r.path.endsWith('/figures'))).toBe(true)
  })

  it('says why when that failed, and can be tried once more', async () => {
    fakeServer({ ...page(h), ...figuresAsked, ...command({ ok: false, op: 'unlock', refusal: { code: 'failed', message: 'The disk is full.' } }) })
    render(<SitePage fingerprint={h.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Try now' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'The site is still locked' }))
    expect(dialog.getByText('The disk is full.')).toBeTruthy()
    expect(dialog.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('can go back to another backup, the one piece of maintenance that is offered', async () => {
    fakeServer(page(h))
    render(<SitePage fingerprint={h.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Use another backup…' }))
    expect(window.location.search).toBe(`?panel=maintenance&which=${h.fingerprint}&what=restore`)
    expect(refusedNow()).toEqual(['Back up now', 'Rename…'])
    expect(restoreSteps(false, 'Home', null, true)[0]).toMatch(/^What is there now is backed up first if it is whole\./)
  })

  it('takes no other maintenance while the change goes on', () => {
    const of = (l: MachineLock) => thingsOf(fleet([locked('box-1', l)]))[0]!.unavailable
    expect(of(GOES_ON)).toMatch(/^The site is locked for the upgrade/)
    expect(of(STUCK)).toBeNull()
  })
})

describe('HQ, when it is locked @SC-2612', () => {
  const hqLock = { ...STUCK, target: 'hq' as const }
  const hq = (lock: MachineLock) => locked('hq-box', lock, { hqMachine: true })

  it('is said once, as HQ, and only as a fact while the change goes on', () => {
    expect(needsYou(fleet([hq(hqLock)]), NOW).map(n => [n.title, n.action])).toEqual([['HQ needs attention', 'Open HQ']])
    expect(needsYou(fleet([hq({ ...GOES_ON, target: 'hq' })]), NOW)).toEqual([])
    expect(menuHq(fleet([hq({ ...GOES_ON, target: 'hq' })]))).toMatchObject({ dot: 'silent', state: 'Locked' })
    expect(hqHealth(undefined, true, true, hqLock)).toMatchObject({ label: 'Needs attention', tone: 'danger' })
  })

  it("has its ways out on HQ's page, with HQ chosen for the restore", async () => {
    fakeServer({ 'GET /fleet': { status: 200, body: fleet([hq(hqLock)]) } })
    window.history.pushState({}, '', '/hq')
    render(<HqRoute part={null} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Use another backup…' }))
    expect(window.location.search).toBe('?panel=maintenance&which=hq&what=restore')
    expect(refusedNow()).toEqual(['Back up now', 'Erase…'])
  })
})
