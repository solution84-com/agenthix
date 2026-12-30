import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetCsrfToken } from '../api/csrf'
import { describeHost } from '../pages/dashboard/words'
import type { FleetHost } from '../pages/dashboard/types'
import { SitePage } from '../pages/site/SitePage'
import { fakeServer } from './fakeServer'
import { figures, host } from './shellFixtures'

/** The projects of a machine that leaves its site, one by one, and those of a site that can't be backed up. */
const today = (hour: number, minute = 0) => { const d = new Date(); d.setHours(hour, minute, 0, 0); return d.toISOString() }
const NOW = new Date(today(15))
const box1 = host('box-1', { siteName: 'Home' })
const box2 = (over: Partial<FleetHost> = {}) => host('box-2', { siteName: '', memberOf: box1.fingerprint, membershipId: 'm-2', node: 'agenthix-2', ...over })
const first = { fingerprint: box1.fingerprint, siteName: 'Home', machineName: 'box-1', lock: null }
const pageOf = (h: FleetHost, more: object = {}) => ({ [`GET /hosts/${h.fingerprint}`]: { status: 200, body: { host: h, members: [], first: h.memberOf ? first : null, ...more } } })
const show = (h: FleetHost) => render(<SitePage fingerprint={h.fingerprint} />)

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); sessionStorage.setItem('csrfToken', 'tok') })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); forgetCsrfToken(); sessionStorage.clear() })

describe('the projects that move off a machine @SC-2612', () => {
  const its = [{ id: 'a', name: 'Shop', moved: true, to: 'box-1' }, { id: 'b', name: 'Storefront', moved: false }, { id: 'c', name: null, moved: false }]
  type Moving = NonNullable<NonNullable<FleetHost['leaving']>['moving']>
  const leaving = (moving: Omit<Moving, 'project' | 'id'>, all = its) =>
    box2({ leaving: { projects: 2, runs: 0, answered: true, heardAt: NOW.toISOString(), its: all, moving: { id: 'b', project: 'Storefront', ...moving } } })
  const rows = async (h: FleetHost) => {
    fakeServer(pageOf(h))
    show(h)
    const list = await screen.findByRole('list', { name: 'Projects that move off box-2' })
    return within(list).getAllByRole('listitem').map(l => l.textContent)
  }

  it('each say whether they have moved, are locked, or wait for their turn @SC-2680', async () => {
    expect(await rows(leaving({ locked: { at: today(14, 2), for: 'copy' } }))).toEqual([
      'ShopMoved to box-1, checked and unlocked.', 'StorefrontLocked since 14:02. Backed up. Now copying what changed.', 'A project that HQ did not nameNot locked yet. It waits for its turn.',
    ])
    cleanup()
    expect((await rows(leaving({ locked: { at: today(14, 2), for: 'backup' } })))[1]).toBe('StorefrontLocked since 14:02. It is backed up now.')
  })

  it('say what is at work before they are locked, and only that it moves while the site says neither @SC-2680', async () => {
    expect((await rows(leaving({ waitsFor: 'run' })))[1]).toBe('StorefrontNot locked yet. An agent is at work on it, and has ten minutes at most to finish.')
    cleanup()
    expect((await rows(leaving({})))[1]).toBe('StorefrontIt is moving now.')
  })

  it('are counted where there are many', async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, moved: i < 5 }))
    const said = await rows(leaving({}, many))
    expect([said[0], said.at(-1), said.length]).toEqual(['5 projectsMoved, checked and unlocked.', '15 projects moreNot locked yet.', 12])
  })
})

describe('backups that keep failing @SC-2612', () => {
  const site = (at: string | null, problem?: string) => {
    const f = figures()
    return host('box-1', { siteName: 'Home', figures: { ...f, backups: { ...f.backups, hourly: { keyMade: true, machines: [{ machine: 'agenthix-1', at, keptOn: null, ...(problem ? { problem } : {}) }] } } } })
  }
  const why = "a project could not be backed up: one of its files can't be read"

  it('need attention once more than one try has failed, without naming the project', () => {
    expect(describeHost(site(today(14), why), NOW).state).toBe('healthy')
    expect(describeHost(site(today(12)), NOW).state).toBe('healthy')
    expect(describeHost(site(today(12), why), NOW)).toMatchObject({
      attention: 'hourly backups are failing', sentence: `Its hourly backups have not all completed since today 12:00: ${why}.`,
    })
  })

  it("are named on the site's page, with the file and what to do @SC-2680", async () => {
    const h = site(today(12), why)
    const failing = [{ id: 'b', name: 'Storefront', since: today(13), lastGoodAt: today(12), why: 'x', file: 'exports/report.csv' }, { id: 'c', name: 'Blog', since: today(13), lastGoodAt: null, why: 'the disk is full' }]
    fakeServer({ ...pageOf(h), [`GET /hosts/${h.fingerprint}/failing-backups`]: { status: 200, body: { failing } } })
    show(h)
    const its = within(await screen.findByRole('region', { name: 'Projects that are not backed up' }))
    expect(its.getAllByRole('listitem').map(l => l.textContent)).toEqual([
      "Storefront has had no backup since today 12:00.This file can't be read: exports/report.csv. Fix its permissions or delete it.",
      'Blog has no backup yet. Each try has failed since today 13:00.The disk is full.',
    ])
    expect(its.getByText(/The site tries again every ten minutes, and keeps the earlier backups of those that have any\. Until it works, these projects can't move/)).toBeTruthy()
  })

  it('are not asked about while none failed', async () => {
    const h = site(today(14))
    const requests = fakeServer(pageOf(h))
    show(h)
    await screen.findByRole('region', { name: 'Machines' })
    expect(requests.some(r => r.path.endsWith('/failing-backups'))).toBe(false)
  })
})
